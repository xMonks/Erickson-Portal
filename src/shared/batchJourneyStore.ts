import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import {
  BatchJourneyRecord,
  buildDefaultChecklist,
  DEFAULT_DURING_ITEMS,
  DEFAULT_MENTORING_ITEMS,
  DEFAULT_POST_ITEMS,
  DEFAULT_PRE_ITEMS,
  JourneyChecklistItem,
  JourneyPhase,
  MENTORING_TEMPLATE_VERSION,
  POST_TEMPLATE_VERSION,
  reconcileDuringChecklist,
  reconcileMentoringChecklist,
  reconcilePostChecklist,
  resolveLegacyLaunchedCompletion,
} from './journeySchedule';

export const BATCH_JOURNEY_SHARD_PREFIX = 'batchJourney_';

const DEFAULT_BY_PHASE: Record<
  JourneyPhase,
  Map<string, Omit<JourneyChecklistItem, 'completed'>>
> = {
  pre: new Map(DEFAULT_PRE_ITEMS.map((i) => [i.id, i])),
  during: new Map(DEFAULT_DURING_ITEMS.map((i) => [i.id, i])),
  post: new Map(DEFAULT_POST_ITEMS.map((i) => [i.id, i])),
  mentoring: new Map(DEFAULT_MENTORING_ITEMS.map((i) => [i.id, i])),
};

export function getBatchJourneyShardDocId(batchId: string): string {
  const safeId = String(batchId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${BATCH_JOURNEY_SHARD_PREFIX}${safeId}`;
}

function hydrateChecklistPhase(
  phase: JourneyPhase,
  items?: JourneyChecklistItem[]
): JourneyChecklistItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const defMap = DEFAULT_BY_PHASE[phase];
  return items.map((item) => {
    const def = defMap.get(item.id);
    if (!def || item.isDefault === false) return item;
    return {
      ...def,
      ...item,
      title: item.title || def.title,
      description: item.description || def.description,
      completed: Boolean(item.completed),
    };
  });
}

export function hydrateBatchJourneyRecord(
  raw: Partial<BatchJourneyRecord> & { batchId: string; batchName?: string }
): BatchJourneyRecord {
  const hydratedPre = raw.preChecklist?.length
    ? hydrateChecklistPhase('pre', raw.preChecklist)
    : buildDefaultChecklist('pre');
  const legacyDone = resolveLegacyLaunchedCompletion(hydratedPre, raw.postChecklist);

  const hydratedDuring = reconcileDuringChecklist(
    hydrateChecklistPhase('during', raw.duringChecklist),
    legacyDone
  );
  const hydratedPost = reconcilePostChecklist(
    hydrateChecklistPhase('post', raw.postChecklist),
    raw.postTemplateVersion,
    legacyDone
  );
  const hydratedMentoring = reconcileMentoringChecklist(
    hydrateChecklistPhase('mentoring', raw.mentoringChecklist),
    raw.mentoringTemplateVersion
  );

  return {
    batchId: raw.batchId,
    batchName: raw.batchName || `Batch ${raw.batchId}`,
    startDate: raw.startDate || '',
    endDate: raw.endDate || '',
    preChecklist: hydratedPre,
    duringChecklist: hydratedDuring,
    postChecklist: hydratedPost,
    mentoringChecklist: hydratedMentoring,
    ...(raw.mentoringSetup ? { mentoringSetup: raw.mentoringSetup } : {}),
    postTemplateVersion: POST_TEMPLATE_VERSION,
    mentoringTemplateVersion: MENTORING_TEMPLATE_VERSION,
    ...(raw.batchNotes ? { batchNotes: raw.batchNotes } : {}),
    ...(raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
    ...(raw.updatedBy ? { updatedBy: raw.updatedBy } : {}),
  };
}

function compactChecklistPhase(
  phase: JourneyPhase,
  items: JourneyChecklistItem[]
): JourneyChecklistItem[] {
  const defMap = DEFAULT_BY_PHASE[phase];
  return (items || []).map((item) => {
    const def = defMap.get(item.id);
    if (!def || item.isDefault === false) {
      return item;
    }
    // Strip static defaults (~80% byte reduction) while preserving mutable user state
    const compact: JourneyChecklistItem = {
      id: item.id,
      title: item.title !== def.title ? item.title : def.title,
      phase,
      completed: Boolean(item.completed),
      isDefault: true,
    };
    if (item.dueOffsetDays !== undefined) compact.dueOffsetDays = item.dueOffsetDays;
    if (item.targetDate) compact.targetDate = item.targetDate;
    if (item.completedAt) compact.completedAt = item.completedAt;
    if (item.completedBy) compact.completedBy = item.completedBy;
    if (item.notes) compact.notes = item.notes;
    return compact;
  });
}

export function compactBatchJourneyForStorage(
  record: BatchJourneyRecord
): BatchJourneyRecord {
  const compacted: BatchJourneyRecord = {
    batchId: record.batchId,
    batchName: record.batchName,
    startDate: record.startDate || '',
    endDate: record.endDate || '',
    preChecklist: compactChecklistPhase('pre', record.preChecklist),
    duringChecklist: compactChecklistPhase('during', record.duringChecklist),
    postChecklist: compactChecklistPhase('post', record.postChecklist),
    mentoringChecklist: compactChecklistPhase('mentoring', record.mentoringChecklist),
    postTemplateVersion: POST_TEMPLATE_VERSION,
    mentoringTemplateVersion: MENTORING_TEMPLATE_VERSION,
    ...(record.mentoringSetup ? { mentoringSetup: record.mentoringSetup } : {}),
    ...(record.batchNotes ? { batchNotes: record.batchNotes } : {}),
    ...(record.updatedAt ? { updatedAt: record.updatedAt } : {}),
    ...(record.updatedBy ? { updatedBy: record.updatedBy } : {}),
  };
  return compacted;
}

/**
 * Loads all sharded settings/batchJourney_<id> docs plus any legacy entries from
 * settings/batchJourneys in one parallel read. Used by server/cron jobs.
 */
export async function loadAllBatchJourneysOnce(
  fbDb: any
): Promise<Record<string, BatchJourneyRecord>> {
  const shardsQuery = query(
    collection(fbDb, 'settings'),
    where(documentId(), '>=', BATCH_JOURNEY_SHARD_PREFIX),
    where(documentId(), '<', `${BATCH_JOURNEY_SHARD_PREFIX}\uf8ff`)
  );

  const [shardsSnap, legacySnap] = await Promise.all([
    getDocs(shardsQuery),
    getDoc(doc(fbDb, 'settings', 'batchJourneys')),
  ]);

  const merged: Record<string, BatchJourneyRecord> = {};

  if (legacySnap.exists() && legacySnap.data()?.journeys) {
    const legMap = legacySnap.data().journeys as Record<string, Partial<BatchJourneyRecord>>;
    Object.entries(legMap).forEach(([id, raw]) => {
      if (!raw || typeof raw !== 'object') return;
      const bId = raw.batchId || id;
      merged[bId] = hydrateBatchJourneyRecord({ ...raw, batchId: bId });
    });
  }

  shardsSnap.forEach((d) => {
    const raw = d.data() as Partial<BatchJourneyRecord> | undefined;
    if (!raw || typeof raw !== 'object') return;
    const bId = raw.batchId || d.id.slice(BATCH_JOURNEY_SHARD_PREFIX.length);
    if (!bId) return;
    merged[bId] = hydrateBatchJourneyRecord({ ...raw, batchId: bId });
  });

  return merged;
}

/**
 * Subscribes in real time to all per-batch sharded docs (and any legacy fallback)
 * while maintaining the exact Record<string, BatchJourneyRecord> shape for views.
 */
export function subscribeAllBatchJourneys(
  fbDb: any,
  onChange: (journeys: Record<string, BatchJourneyRecord>) => void
): () => void {
  let legacyMap: Record<string, BatchJourneyRecord> = {};
  let shardsMap: Record<string, BatchJourneyRecord> = {};

  const emit = () => {
    onChange({ ...legacyMap, ...shardsMap });
  };

  const shardsQuery = query(
    collection(fbDb, 'settings'),
    where(documentId(), '>=', BATCH_JOURNEY_SHARD_PREFIX),
    where(documentId(), '<', `${BATCH_JOURNEY_SHARD_PREFIX}\uf8ff`)
  );

  const unsubShards = onSnapshot(shardsQuery, (snap) => {
    const next: Record<string, BatchJourneyRecord> = {};
    snap.forEach((d) => {
      const raw = d.data() as Partial<BatchJourneyRecord> | undefined;
      if (!raw || typeof raw !== 'object') return;
      const bId = raw.batchId || d.id.slice(BATCH_JOURNEY_SHARD_PREFIX.length);
      if (!bId) return;
      next[bId] = hydrateBatchJourneyRecord({ ...raw, batchId: bId });
    });
    shardsMap = next;
    emit();
  });

  const unsubLegacy = onSnapshot(doc(fbDb, 'settings', 'batchJourneys'), (snap) => {
    const next: Record<string, BatchJourneyRecord> = {};
    if (snap.exists() && snap.data()?.journeys) {
      const leg = snap.data().journeys as Record<string, Partial<BatchJourneyRecord>>;
      Object.entries(leg).forEach(([id, raw]) => {
        if (!raw || typeof raw !== 'object') return;
        const bId = raw.batchId || id;
        next[bId] = hydrateBatchJourneyRecord({ ...raw, batchId: bId });
      });
    }
    legacyMap = next;
    emit();
  });

  return () => {
    unsubShards();
    unsubLegacy();
  };
}

/**
 * Atomically mutates a single batch's sharded document (settings/batchJourney_<id>),
 * seeding from legacy settings/batchJourneys on first touch if not yet migrated.
 */
export async function mutateBatchJourneyShard(
  fbDb: any,
  batchMeta: { id: string; name: string; startDate: string; endDate: string },
  updater: (current: BatchJourneyRecord) => BatchJourneyRecord,
  actor: string
): Promise<BatchJourneyRecord> {
  const shardRef = doc(fbDb, 'settings', getBatchJourneyShardDocId(batchMeta.id));
  const legacyRef = doc(fbDb, 'settings', 'batchJourneys');

  let resultRecord!: BatchJourneyRecord;

  await runTransaction(fbDb, async (tx) => {
    const shardSnap = await tx.get(shardRef);
    let existingBatch: Partial<BatchJourneyRecord> | undefined = shardSnap.exists()
      ? (shardSnap.data() as Partial<BatchJourneyRecord>)
      : undefined;

    if (!existingBatch) {
      const legacySnap = await tx.get(legacyRef);
      if (legacySnap.exists() && legacySnap.data()?.journeys?.[batchMeta.id]) {
        existingBatch = legacySnap.data().journeys[batchMeta.id] as Partial<BatchJourneyRecord>;
      }
    }

    const hydratedBase = hydrateBatchJourneyRecord({
      ...(existingBatch || {}),
      batchId: batchMeta.id,
      batchName: existingBatch?.batchName || batchMeta.name,
      startDate: existingBatch?.startDate ?? batchMeta.startDate ?? '',
      endDate: existingBatch?.endDate ?? batchMeta.endDate ?? '',
    });

    const updatedRecord = updater(hydratedBase);
    updatedRecord.postTemplateVersion = POST_TEMPLATE_VERSION;
    updatedRecord.mentoringTemplateVersion = MENTORING_TEMPLATE_VERSION;
    updatedRecord.updatedAt = new Date().toISOString();
    updatedRecord.updatedBy = actor;

    const compacted = compactBatchJourneyForStorage(updatedRecord);
    tx.set(shardRef, compacted);
    resultRecord = updatedRecord;
  });

  return resultRecord;
}

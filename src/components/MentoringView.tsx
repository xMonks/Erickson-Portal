import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { motion } from 'motion/react';
import {
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Loader2,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { NumberTicker } from '@/components/ui/number-ticker';
import { BorderBeam } from '@/components/ui/border-beam';
import { ShimmerButton } from '@/components/ui/shimmer-button';
import { PortalView } from './Sidebar';
import { logActivity } from '../utils/activityLogger';
import MentoringSetupModal, {
  MentoringAttendanceState,
  MentoringCohortSetup,
  MentoringMemberRef,
  MentoringParticipantProgress,
} from './MentoringSetupModal';
import MentoringAttendanceModal from './MentoringAttendanceModal';
import {
  buildDefaultScheduleSettings,
  exportMentoringSchedulePdf,
} from '../utils/mentoringSchedulePdf';
import {
  addDaysYmd,
  BatchJourneyRecord as BaseBatchJourneyRecord,
  buildDefaultChecklist,
  DEFAULT_BATCH_RECORDS,
  formatYmdReadable,
  MENTORING_TEMPLATE_VERSION,
  POST_TEMPLATE_VERSION,
  reconcileDuringChecklist,
  reconcileMentoringChecklist,
  reconcilePostChecklist,
  resolveLegacyLaunchedCompletion,
} from '../shared/journeySchedule';

type BatchJourneyRecord = BaseBatchJourneyRecord<MentoringCohortSetup>;

interface ParticipantSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  batchNumber: string;
}

interface MentoringViewProps {
  currentUser?: string;
  allowedViews?: PortalView[];
  onNavigate?: (view: PortalView) => void;
}

const MENTORING_FORM_URL = 'https://forms.gle/61KdXWTDTKJXCpHk9';
const MENTORING_ZOOM_ID = '319 114 1277';
const MENTORING_ZOOM_PASSCODE = '9HW1GW';

function computeBatchMetrics(
  batchId: string,
  batchName: string,
  batchParticipants: ParticipantSummary[],
  journey: BatchJourneyRecord
) {
  const setup = journey.mentoringSetup;
  const groups = setup?.groups || [];
  const excludedSet = new Set(setup?.excludedMemberIds || []);
  const currentActive: MentoringMemberRef[] = batchParticipants
    .filter((p) => !excludedSet.has(p.id))
    .map((p) => ({
      id: p.id,
      name: `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.email || 'Participant',
      email: p.email || '',
      batchNumber: p.batchNumber,
    })) as any;

  const included = (setup?.includedMembers || []).filter(
    (m) => !excludedSet.has(m.id) && !currentActive.some((c) => c.id === m.id)
  );

  const activeRoster: Array<MentoringMemberRef & { groupName: string }> =
    groups.length > 0
      ? groups.flatMap((g) => g.members.map((m) => ({ ...m, groupName: g.name })))
      : [...currentActive, ...included].map((m) => ({ ...m, groupName: 'Group A (Pending)' }));

  // Deduplicate activeRoster by member id
  const rosterById = new Map<string, MentoringMemberRef & { groupName: string }>();
  activeRoster.forEach((m) => {
    if (!rosterById.has(m.id)) rosterById.set(m.id, m);
  });
  const uniqueRoster = Array.from(rosterById.values());

  const attRecords = setup?.attendance?.records || {};
  let present = 0;
  let absent = 0;
  let excused = 0;
  let marked = 0;
  const sessionsMarked = new Set<string>();

  Object.values(attRecords).forEach((row) => {
    Object.entries(row || {}).forEach(([sKey, st]) => {
      if (st && st !== 'unmarked') {
        marked++;
        sessionsMarked.add(sKey);
        if (st === 'present') present++;
        else if (st === 'absent') absent++;
        else if (st === 'excused') excused++;
      }
    });
  });

  const attendanceRate = marked > 0 ? Math.round((present / marked) * 100) : null;

  const progressMap = setup?.participantProgress || {};
  let recordingsDone = 0;
  let oralCleared = 0;
  let certsIssued = 0;
  let accCertified = 0;
  uniqueRoster.forEach((m) => {
    const pr = progressMap[m.id];
    if (pr?.recordingSubmitted) recordingsDone++;
    if (pr?.oralStatus === 'cleared') oralCleared++;
    if (pr?.certificateIssued) certsIssued++;
    if (pr?.accStatus === 'certified') accCertified++;
  });

  const mentoringAnchor = journey.endDate || journey.startDate || '';
  const mentoringStartYmd = mentoringAnchor ? addDaysYmd(mentoringAnchor, 30) : '';
  const checklistDone = journey.mentoringChecklist.filter((i) => i.completed).length;

  return {
    batchId,
    batchName,
    groups,
    totalPairs: groups.reduce((s, g) => s + g.pairs.length, 0),
    excludedCount: excludedSet.size,
    includedCount: included.length,
    uniqueRoster,
    present,
    absent,
    excused,
    marked,
    sessionsMarkedCount: sessionsMarked.size,
    attendanceRate,
    recordingsDone,
    oralCleared,
    certsIssued,
    accCertified,
    mentoringStartYmd,
    checklistDone,
    checklistTotal: journey.mentoringChecklist.length,
  };
}

export default function MentoringView({
  currentUser = 'admin',
  allowedViews,
  onNavigate,
}: MentoringViewProps) {
  const [participants, setParticipants] = useState<ParticipantSummary[]>([]);
  const [roiBatches, setRoiBatches] = useState<
    Array<{ id: string; name: string; startDate: string; endDate: string }>
  >([]);
  const [journeysMap, setJourneysMap] = useState<Record<string, BatchJourneyRecord>>({});
  const [loading, setLoading] = useState(true);

  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [batchSearch, setBatchSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState<'all' | 'configured' | 'pending'>('all');
  const [activeSubTab, setActiveSubTab] = useState<'manage' | 'attendance' | 'reports'>('manage');

  const [showSetupModal, setShowSetupModal] = useState(false);
  const [savingSetup, setSavingSetup] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [savingChecklistId, setSavingChecklistId] = useState<string | null>(null);

  // Per-participant deliverables draft for active batch
  const [progressDraft, setProgressDraft] = useState<
    Record<string, MentoringParticipantProgress>
  >({});
  const [progressDirty, setProgressDirty] = useState(false);
  const [savingProgress, setSavingProgress] = useState(false);
  const [deliverableSearch, setDeliverableSearch] = useState('');
  const [previewGroupIdx, setPreviewGroupIdx] = useState(0);

  useEffect(() => {
    const unsubParticipants = onSnapshot(query(collection(db, 'participants')), (snap) => {
      const list: ParticipantSummary[] = [];
      snap.forEach((d) => {
        const raw = d.data();
        list.push({
          id: d.id,
          firstName: raw.firstName || '',
          lastName: raw.lastName || '',
          email: raw.email || '',
          phone: raw.phone || '',
          batchNumber: String(raw.batchNumber || '').trim(),
        });
      });
      setParticipants(list);
      setLoading(false);
    });

    const unsubRoi = onSnapshot(doc(db, 'settings', 'roiData'), (snap) => {
      const list: Array<{ id: string; name: string; startDate: string; endDate: string }> =
        snap.exists()
          ? (snap.data()?.batches || []).map((b: any) => ({
              id: String(b.id || '').trim(),
              name: String(b.name || `Batch ${b.id}`),
              startDate: String(b.startDate || '').trim(),
              endDate: String(b.endDate || '').trim(),
            }))
          : [];
      DEFAULT_BATCH_RECORDS.forEach((def) => {
        if (!list.some((b) => b.id === def.id)) {
          list.push({ ...def, endDate: '' });
        }
      });
      setRoiBatches(list);
    });

    const unsubJourneys = onSnapshot(doc(db, 'settings', 'batchJourneys'), (snap) => {
      setJourneysMap(
        snap.exists() ? ((snap.data()?.journeys as Record<string, BatchJourneyRecord>) || {}) : {}
      );
    });

    return () => {
      unsubParticipants();
      unsubRoi();
      unsubJourneys();
    };
  }, []);

  const allBatches = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; startDate: string; endDate: string; participantCount: number }
    >();

    roiBatches.forEach((b) => {
      if (!b.id) return;
      map.set(b.id, {
        id: b.id,
        name: b.name || `Batch ${b.id}`,
        startDate: b.startDate || '',
        endDate: b.endDate || '',
        participantCount: 0,
      });
    });

    Object.entries(journeysMap).forEach(([id, j]) => {
      const prev = map.get(id);
      map.set(id, {
        id,
        name: prev?.name || j.batchName || `Batch ${id}`,
        startDate: j.startDate || prev?.startDate || '',
        endDate: j.endDate || prev?.endDate || '',
        participantCount: 0,
      });
    });

    participants.forEach((p) => {
      const bId = p.batchNumber;
      if (!bId) return;
      const existing = map.get(bId);
      if (existing) {
        existing.participantCount += 1;
      } else {
        map.set(bId, {
          id: bId,
          name: `Batch ${bId}`,
          startDate: '',
          endDate: '',
          participantCount: 1,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const na = parseInt(a.id, 10);
      const nb = parseInt(b.id, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return nb - na;
      return b.id.localeCompare(a.id);
    });
  }, [roiBatches, journeysMap, participants]);

  const getBatchJourney = (batch: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
  }): BatchJourneyRecord => {
    const saved = journeysMap[batch.id];
    const preChecklist = saved?.preChecklist?.length
      ? saved.preChecklist
      : buildDefaultChecklist('pre');
    const legacyDone = resolveLegacyLaunchedCompletion(saved?.preChecklist, saved?.postChecklist);
    return {
      batchId: batch.id,
      batchName: saved?.batchName || batch.name,
      startDate: saved?.startDate || batch.startDate || '',
      endDate: saved?.endDate || batch.endDate || '',
      preChecklist,
      duringChecklist: reconcileDuringChecklist(saved?.duringChecklist, legacyDone),
      postChecklist: reconcilePostChecklist(
        saved?.postChecklist,
        saved?.postTemplateVersion,
        legacyDone
      ),
      mentoringChecklist: reconcileMentoringChecklist(
        saved?.mentoringChecklist,
        saved?.mentoringTemplateVersion
      ),
      mentoringSetup: saved?.mentoringSetup,
      postTemplateVersion: POST_TEMPLATE_VERSION,
      mentoringTemplateVersion: MENTORING_TEMPLATE_VERSION,
      batchNotes: saved?.batchNotes || '',
      updatedAt: saved?.updatedAt,
      updatedBy: saved?.updatedBy,
    };
  };

  // Pick initial batch preferring configured mentoring cohorts or latest batch
  useEffect(() => {
    if (allBatches.length === 0) return;
    if (selectedBatchId && allBatches.some((b) => b.id === selectedBatchId)) return;
    const configured = allBatches.find((b) => Boolean(journeysMap[b.id]?.mentoringSetup?.groups?.length));
    setSelectedBatchId(configured?.id || allBatches[0].id);
  }, [allBatches, journeysMap, selectedBatchId]);

  const allBatchReports = useMemo(() => {
    return allBatches.map((batch) => {
      const journey = getBatchJourney(batch);
      const batchParts = participants.filter((p) => p.batchNumber === batch.id);
      return computeBatchMetrics(batch.id, batch.name, batchParts, journey);
    });
  }, [allBatches, participants, journeysMap]);

  const filteredBatches = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    return allBatches.filter((b) => {
      const setup = journeysMap[b.id]?.mentoringSetup;
      const isConfigured = Boolean(setup?.groups?.length);
      if (batchFilter === 'configured' && !isConfigured) return false;
      if (batchFilter === 'pending' && isConfigured) return false;
      if (q) {
        return (
          b.name.toLowerCase().includes(q) ||
          b.id.toLowerCase().includes(q) ||
          (b.startDate || '').includes(q)
        );
      }
      return true;
    });
  }, [allBatches, journeysMap, batchFilter, batchSearch]);

  const selectedBatchMeta = useMemo(
    () => allBatches.find((b) => b.id === selectedBatchId) || allBatches[0] || null,
    [allBatches, selectedBatchId]
  );

  const selectedJourney = useMemo(
    () => (selectedBatchMeta ? getBatchJourney(selectedBatchMeta) : null),
    [selectedBatchMeta, journeysMap]
  );

  const selectedBatchParticipants = useMemo(
    () =>
      selectedBatchMeta
        ? participants.filter((p) => p.batchNumber === selectedBatchMeta.id)
        : [],
    [participants, selectedBatchMeta]
  );

  const selectedMetrics = useMemo(() => {
    if (!selectedBatchMeta || !selectedJourney) return null;
    return computeBatchMetrics(
      selectedBatchMeta.id,
      selectedBatchMeta.name,
      selectedBatchParticipants,
      selectedJourney
    );
  }, [selectedBatchMeta, selectedJourney, selectedBatchParticipants]);

  // Sync participant progress draft when batch or Firestore setup updates
  useEffect(() => {
    setProgressDraft({ ...(selectedJourney?.mentoringSetup?.participantProgress || {}) });
    setProgressDirty(false);
    setPreviewGroupIdx(0);
  }, [selectedBatchMeta?.id, selectedJourney?.mentoringSetup?.participantProgress]);

  // Global aggregate KPIs across cohorts
  const globalStats = useMemo(() => {
    const configuredBatches = allBatchReports.filter((r) => r.groups.length > 0);
    const totalMentees = configuredBatches.reduce((s, r) => s + r.uniqueRoster.length, 0);
    const totalPresent = allBatchReports.reduce((s, r) => s + r.present, 0);
    const totalMarked = allBatchReports.reduce((s, r) => s + r.marked, 0);
    const overallAttPct = totalMarked > 0 ? Math.round((totalPresent / totalMarked) * 100) : 0;
    const totalCertsOrAcc = allBatchReports.reduce(
      (s, r) => s + r.certsIssued + r.accCertified,
      0
    );
    return {
      configuredCount: configuredBatches.length,
      totalBatches: allBatchReports.length,
      totalMentees,
      overallAttPct,
      totalCertsOrAcc,
    };
  }, [allBatchReports]);

  // Selected batch analytics for Reports tab
  const sessionChartData = useMemo(() => {
    if (!selectedMetrics || !selectedJourney) return [];
    const schedule = buildDefaultScheduleSettings(
      selectedMetrics.mentoringStartYmd || undefined,
      selectedJourney.mentoringSetup?.schedule
    );
    const sessions = schedule.sessions || [];
    const groups = selectedMetrics.groups;
    const attRecords = selectedJourney.mentoringSetup?.attendance?.records || {};

    return sessions.map((s) => {
      let pCount = 0;
      let aCount = 0;
      let eCount = 0;
      let uCount = 0;
      const targetGroups =
        groups.length > 0
          ? groups
          : [{ id: 'group_1', members: selectedMetrics.uniqueRoster }];

      targetGroups.forEach((g) => {
        g.members.forEach((m) => {
          const st = attRecords[`${g.id}:${m.id}`]?.[String(s.sessionNumber)] || 'unmarked';
          if (st === 'present') pCount++;
          else if (st === 'absent') aCount++;
          else if (st === 'excused') eCount++;
          else uCount++;
        });
      });

      return {
        session: `S${s.sessionNumber}`,
        Present: pCount,
        Absent: aCount,
        Excused: eCount,
        Unmarked: uCount,
      };
    });
  }, [selectedMetrics, selectedJourney]);

  const readinessFunnelData = useMemo(() => {
    if (!selectedMetrics) return [];
    const total = selectedMetrics.uniqueRoster.length;
    return [
      { name: 'Active Roster', value: total, color: '#3b82f6' },
      { name: 'Recordings Submitted', value: selectedMetrics.recordingsDone, color: '#8b5cf6' },
      { name: 'Oral Cleared', value: selectedMetrics.oralCleared, color: '#10b981' },
      { name: 'Certificates Issued', value: selectedMetrics.certsIssued, color: '#f59e0b' },
      { name: 'ACC Certified', value: selectedMetrics.accCertified, color: '#06b6d4' },
    ];
  }, [selectedMetrics]);

  // Transactional Firestore mutator (same atomic pattern as JourneyView)
  const mutateBatchJourney = async (
    batchMeta: { id: string; name: string; startDate: string; endDate: string },
    updater: (current: BatchJourneyRecord) => BatchJourneyRecord
  ) => {
    const journeysRef = doc(db, 'settings', 'batchJourneys');
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(journeysRef);
      const existingData = snap.exists() ? snap.data() : {};
      const existingJourneys: Record<string, BatchJourneyRecord> = {
        ...(existingData?.journeys || {}),
      };
      const existingBatch = existingJourneys[batchMeta.id];
      const legacyDone = resolveLegacyLaunchedCompletion(
        existingBatch?.preChecklist,
        existingBatch?.postChecklist
      );
      const baseRecord: BatchJourneyRecord = {
        batchId: batchMeta.id,
        batchName: existingBatch?.batchName || batchMeta.name,
        startDate: existingBatch?.startDate ?? batchMeta.startDate ?? '',
        endDate: existingBatch?.endDate ?? batchMeta.endDate ?? '',
        preChecklist: existingBatch?.preChecklist?.length
          ? existingBatch.preChecklist
          : buildDefaultChecklist('pre'),
        duringChecklist: reconcileDuringChecklist(existingBatch?.duringChecklist, legacyDone),
        postChecklist: reconcilePostChecklist(
          existingBatch?.postChecklist,
          existingBatch?.postTemplateVersion,
          legacyDone
        ),
        mentoringChecklist: reconcileMentoringChecklist(
          existingBatch?.mentoringChecklist,
          existingBatch?.mentoringTemplateVersion
        ),
        ...(existingBatch?.mentoringSetup ? { mentoringSetup: existingBatch.mentoringSetup } : {}),
        postTemplateVersion: POST_TEMPLATE_VERSION,
        mentoringTemplateVersion: MENTORING_TEMPLATE_VERSION,
        batchNotes: existingBatch?.batchNotes || '',
      };

      const updatedRecord = updater(baseRecord);
      updatedRecord.postTemplateVersion = POST_TEMPLATE_VERSION;
      updatedRecord.mentoringTemplateVersion = MENTORING_TEMPLATE_VERSION;
      updatedRecord.updatedAt = new Date().toISOString();
      updatedRecord.updatedBy = currentUser;

      existingJourneys[batchMeta.id] = updatedRecord;
      tx.set(
        journeysRef,
        {
          journeys: existingJourneys,
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser,
        },
        { merge: true }
      );
    });
  };

  const handleSaveMentoringSetup = async (setup: MentoringCohortSetup) => {
    if (!selectedBatchMeta) return;
    setSavingSetup(true);
    try {
      const hasGroups = setup.groups.length > 0;
      const groupSummary = setup.groups.map((g) => `${g.name} (${g.size})`).join(', ');
      const totalPairs = setup.groups.reduce((sum, g) => sum + g.pairs.length, 0);
      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        mentoringSetup: {
          ...setup,
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser,
        },
        mentoringChecklist: record.mentoringChecklist.map((item) =>
          item.id === 'mentoring_cohort_setup'
            ? {
                ...item,
                completed: hasGroups,
                ...(hasGroups
                  ? {
                      completedAt: new Date().toISOString(),
                      completedBy: currentUser,
                      notes: `Configured ${setup.groups.length} group(s): ${groupSummary} · ${totalPairs} pairs`,
                    }
                  : {
                      notes: 'All mentoring groups deleted',
                    }),
              }
            : item
        ),
      }));
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: hasGroups ? 'Configured mentoring cohort pairs' : 'Cleared mentoring groups',
        summary: hasGroups
          ? `Saved Mentoring Setup for ${selectedBatchMeta.name}: ${groupSummary} (${totalPairs} pairs)`
          : `Cleared all mentoring groups for ${selectedBatchMeta.name}`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
      });
      setShowSetupModal(false);
    } catch (err) {
      console.error(err);
      alert('Failed to save mentoring cohort setup.');
    } finally {
      setSavingSetup(false);
    }
  };

  const handleDeleteGroup = async (groupIdx: number) => {
    if (!selectedBatchMeta) return;
    const targetGroup = activeGroups[groupIdx];
    if (!targetGroup) return;
    if (
      !window.confirm(
        `Delete ${targetGroup.name} (${targetGroup.pairs.length} pairs) from ${selectedBatchMeta.name}?`
      )
    ) {
      return;
    }

    setSavingSetup(true);
    try {
      const nextGroups = activeGroups
        .filter((_, idx) => idx !== groupIdx)
        .map((g, idx) => ({
          ...g,
          id: `group-${idx + 1}`,
          name: `Group ${String.fromCharCode(65 + idx)}`,
        }));
      const hasGroups = nextGroups.length > 0;
      const groupSummary = nextGroups.map((g) => `${g.name} (${g.size})`).join(', ');
      const totalPairs = nextGroups.reduce((sum, g) => sum + g.pairs.length, 0);

      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        mentoringSetup: {
          ...(record.mentoringSetup || {}),
          groups: nextGroups,
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser,
        },
        mentoringChecklist: record.mentoringChecklist.map((item) =>
          item.id === 'mentoring_cohort_setup'
            ? {
                ...item,
                completed: hasGroups,
                ...(hasGroups
                  ? {
                      completedAt: new Date().toISOString(),
                      completedBy: currentUser,
                      notes: `Configured ${nextGroups.length} group(s): ${groupSummary} · ${totalPairs} pairs`,
                    }
                  : {
                      notes: `Deleted ${targetGroup.name} — no mentoring groups remaining`,
                    }),
              }
            : item
        ),
      }));

      setPreviewGroupIdx((prev) => Math.min(prev, Math.max(0, nextGroups.length - 1)));
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Deleted mentoring group',
        summary: `Deleted ${targetGroup.name} from ${selectedBatchMeta.name} (${nextGroups.length} group(s) remaining)`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
      });
    } catch (err) {
      console.error(err);
      alert('Failed to delete mentoring group.');
    } finally {
      setSavingSetup(false);
    }
  };

  const handleSaveAttendance = async (attendance: MentoringAttendanceState) => {
    if (!selectedBatchMeta) return;
    setSavingAttendance(true);
    try {
      let totalPresent = 0;
      let totalMarked = 0;
      Object.values(attendance.records || {}).forEach((row) => {
        Object.values(row || {}).forEach((st) => {
          if (st && st !== 'unmarked') {
            totalMarked++;
            if (st === 'present') totalPresent++;
          }
        });
      });
      const ratePct = totalMarked > 0 ? Math.round((totalPresent / totalMarked) * 100) : 0;
      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        mentoringSetup: {
          ...(record.mentoringSetup || { groups: [] }),
          attendance: {
            ...attendance,
            updatedAt: new Date().toISOString(),
            updatedBy: currentUser,
          },
        },
        mentoringChecklist: record.mentoringChecklist.map((item) =>
          item.id === 'mentoring_participant_sheet'
            ? {
                ...item,
                notes: `Mentoring attendance saved: ${totalPresent}/${totalMarked} present (${ratePct}%) on ${new Date().toLocaleDateString()}`,
              }
            : item
        ),
      }));
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Updated mentoring attendance',
        summary: `Recorded mentoring attendance for ${selectedBatchMeta.name}: ${totalPresent}/${totalMarked} present (${ratePct}%)`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
      });
    } catch (err) {
      console.error(err);
      alert('Failed to save mentoring attendance.');
    } finally {
      setSavingAttendance(false);
    }
  };

  const handleUpdateDeliverable = (
    memberId: string,
    patch: Partial<MentoringParticipantProgress>
  ) => {
    setProgressDraft((prev) => ({
      ...prev,
      [memberId]: {
        ...(prev[memberId] || {}),
        ...patch,
      },
    }));
    setProgressDirty(true);
  };

  const handleSaveDeliverables = async () => {
    if (!selectedBatchMeta) return;
    setSavingProgress(true);
    try {
      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        mentoringSetup: {
          ...(record.mentoringSetup || { groups: [] }),
          participantProgress: progressDraft,
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser,
        },
      }));
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Updated mentoring deliverables & credential tracker',
        summary: `Updated participant recordings, oral assessments & ACC statuses for ${selectedBatchMeta.name}`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
      });
      setProgressDirty(false);
    } catch (err) {
      console.error(err);
      alert('Failed to save mentoring deliverables.');
    } finally {
      setSavingProgress(false);
    }
  };

  const handleToggleChecklistStep = async (itemId: string) => {
    if (!selectedBatchMeta) return;
    setSavingChecklistId(itemId);
    try {
      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        mentoringChecklist: record.mentoringChecklist.map((item) => {
          if (item.id !== itemId) return item;
          const nextDone = !item.completed;
          return {
            ...item,
            completed: nextDone,
            ...(nextDone
              ? { completedAt: new Date().toISOString(), completedBy: currentUser }
              : {}),
          };
        }),
      }));
    } catch (err) {
      console.error(err);
    } finally {
      setSavingChecklistId(null);
    }
  };

  const handleExportFullReportCsv = () => {
    if (!selectedBatchMeta || !selectedMetrics || !selectedJourney) return;
    const schedule = buildDefaultScheduleSettings(
      selectedMetrics.mentoringStartYmd || undefined,
      selectedJourney.mentoringSetup?.schedule
    );
    const sessions = schedule.sessions || [];
    const attRecords = selectedJourney.mentoringSetup?.attendance?.records || {};
    const progMap = selectedJourney.mentoringSetup?.participantProgress || {};
    const escapeCell = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;

    const headers = [
      'Batch',
      'Group',
      'Participant',
      'Email',
      'Source Batch',
      ...sessions.map((s) => `S${s.sessionNumber} (${s.date})`),
      'Present Count',
      'Marked Count',
      'Attendance %',
      'Check-in Confirmed',
      'Recording Submitted',
      'Transcript Submitted',
      'Oral Assessment',
      'Certificate Issued',
      'ACC Status',
    ];

    const rows: string[] = [];
    const targetGroups =
      selectedMetrics.groups.length > 0
        ? selectedMetrics.groups
        : [{ id: 'group_1', name: 'Group A', members: selectedMetrics.uniqueRoster }];

    targetGroups.forEach((grp) => {
      grp.members.forEach((m) => {
        const recRow = attRecords[`${grp.id}:${m.id}`] || {};
        let pCount = 0;
        let mCount = 0;
        const sCells = sessions.map((s) => {
          const st = recRow[String(s.sessionNumber)] || 'unmarked';
          if (st !== 'unmarked') {
            mCount++;
            if (st === 'present') pCount++;
          }
          return st === 'unmarked' ? '' : st.toUpperCase();
        });
        const pct = mCount > 0 ? `${Math.round((pCount / mCount) * 100)}%` : 'N/A';
        const pr = progMap[m.id] || {};
        rows.push(
          [
            selectedBatchMeta.name,
            grp.name,
            m.name,
            m.email,
            m.sourceBatch || selectedBatchMeta.id,
            ...sCells,
            String(pCount),
            String(mCount),
            pct,
            pr.checkInConfirmed ? 'Yes' : 'No',
            pr.recordingSubmitted ? 'Yes' : 'Pending',
            pr.transcriptSubmitted ? 'Yes' : 'Pending',
            (pr.oralStatus || 'pending').toUpperCase(),
            pr.certificateIssued ? 'Issued' : 'Pending',
            (pr.accStatus || 'in_progress').replace('_', ' ').toUpperCase(),
          ]
            .map(escapeCell)
            .join(',')
        );
      });
    });

    const csv = [headers.map(escapeCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedBatchMeta.name.replace(/\s+/g, '_')}_Full_Mentoring_Report.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
        <p className="text-sm font-medium text-slate-500">Loading Mentoring Workspace…</p>
      </div>
    );
  }

  const filteredRosterForDeliverables = (selectedMetrics?.uniqueRoster || []).filter((m) => {
    const q = deliverableSearch.trim().toLowerCase();
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
  });

  const activeGroups = selectedJourney?.mentoringSetup?.groups || [];
  const safePreviewIdx = Math.min(previewGroupIdx, Math.max(0, activeGroups.length - 1));
  const previewGroup = activeGroups[safePreviewIdx];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 pb-12"
    >
      {/* Top Executive Mentoring Hero & Global KPIs */}
      <div className="relative overflow-hidden bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <BorderBeam size={240} duration={11} colorFrom="#6366f1" colorTo="#3b82f6" />
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-700 uppercase tracking-wider">
                <Award className="w-3.5 h-3.5" />
                Mentoring &amp; Credential Center
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-[11px] font-semibold text-slate-700">
                Zoom ID: <strong className="font-mono">{MENTORING_ZOOM_ID}</strong> · Passcode:{' '}
                <strong className="font-mono">{MENTORING_ZOOM_PASSCODE}</strong>
              </span>
            </div>
            <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
              Mentoring Management, Attendance &amp; Reports
            </h2>
            <p className="text-sm text-slate-500">
              Manage cohort mentoring groups, cross-batch inclusions &amp; opt-out exceptions, track S1–S9 attendance, verify recordings &amp; oral assessments, and export executive mentoring reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={MENTORING_FORM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Check-in Form
            </a>
            {(!allowedViews || allowedViews.includes('journey')) && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('journey')}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                Open Journey Map <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
            {selectedBatchMeta && (
              <ShimmerButton
                type="button"
                onClick={() => setShowSetupModal(true)}
                background="linear-gradient(135deg, #4f46e5 0%, #2563eb 100%)"
                shimmerColor="#e0e7ff"
                borderRadius="12px"
                className="px-4 py-2 text-xs font-bold gap-1.5"
              >
                <Users className="w-3.5 h-3.5" />
                {activeGroups.length > 0 ? 'Manage Groups & Pairs' : 'Setup Mentoring Cohorts'}
              </ShimmerButton>
            )}
          </div>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
          <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-300">
              Configured Mentoring Cohorts
            </div>
            <div className="text-3xl font-black font-mono">
              <NumberTicker value={globalStats.configuredCount} className="text-white" />
              <span className="text-sm font-semibold text-slate-400 ml-1.5">
                / {globalStats.totalBatches}
              </span>
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Active Mentoring Mentees
            </div>
            <div className="text-3xl font-black text-slate-900 font-mono">
              <NumberTicker value={globalStats.totalMentees} className="text-slate-900" />
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Overall Attendance Rate
            </div>
            <div className="text-3xl font-black text-emerald-900 font-mono">
              <NumberTicker value={globalStats.overallAttPct} className="text-emerald-900" />%
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              Certs &amp; ACC Completed
            </div>
            <div className="text-3xl font-black text-indigo-900 font-mono">
              <NumberTicker value={globalStats.totalCertsOrAcc} className="text-indigo-900" />
            </div>
          </div>
        </div>
      </div>

      {/* Horizontal Batch Selector Strip */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="text-base font-bold text-slate-900">
              Mentoring Cohorts ({allBatches.length})
            </h3>
            <div className="flex gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'configured', label: 'Configured' },
                  { id: 'pending', label: 'Pending Setup' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBatchFilter(tab.id)}
                  className={`py-1 px-2.5 rounded-lg transition-colors cursor-pointer ${
                    batchFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={batchSearch}
              onChange={(e) => setBatchSearch(e.target.value)}
              placeholder="Search cohort or date..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex items-stretch gap-3 overflow-x-auto pb-2 custom-scrollbar">
          {filteredBatches.map((batch) => {
            const report = allBatchReports.find((r) => r.batchId === batch.id);
            const isSelected = batch.id === selectedBatchMeta?.id;
            const configured = Boolean(report && report.groups.length > 0);
            return (
              <button
                key={batch.id}
                type="button"
                onClick={() => setSelectedBatchId(batch.id)}
                className={`w-[240px] shrink-0 text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                  isSelected
                    ? 'bg-indigo-50/75 border-indigo-500 ring-2 ring-indigo-500/15 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-slate-900 truncate">{batch.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                      configured
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {configured ? `${report?.groups.length} Grp` : 'Pending'}
                  </span>
                </div>

                <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
                  <span className="truncate flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {report?.mentoringStartYmd
                      ? `Mentoring ${formatYmdReadable(report.mentoringStartYmd)}`
                      : 'Dates TBD'}
                  </span>
                  <span className="font-semibold text-slate-700 shrink-0">
                    {report?.uniqueRoster.length || 0}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="px-2 py-1 rounded-lg bg-white border border-slate-200/80 flex justify-between">
                    <span className="text-slate-500">Attendance</span>
                    <span className="font-bold text-emerald-700 font-mono">
                      {report?.attendanceRate !== null && report?.attendanceRate !== undefined
                        ? `${report.attendanceRate}%`
                        : '—'}
                    </span>
                  </div>
                  <div className="px-2 py-1 rounded-lg bg-white border border-slate-200/80 flex justify-between">
                    <span className="text-slate-500">Steps</span>
                    <span className="font-bold text-indigo-700 font-mono">
                      {report?.checklistDone || 0}/{report?.checklistTotal || 12}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Batch Workspace */}
      {selectedBatchMeta && selectedJourney && selectedMetrics && (
        <div className="space-y-6">
          {/* Sub-Tab Bar (Manage / Attendance / Reports) */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-bold text-slate-950">
                  {selectedBatchMeta.name} — Mentoring Workspace
                </h3>
                {selectedMetrics.excludedCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700">
                    {selectedMetrics.excludedCount} Excluded
                  </span>
                )}
                {selectedMetrics.includedCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
                    +{selectedMetrics.includedCount} Cross-Batch Included
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Active Roster: <strong className="text-slate-800">{selectedMetrics.uniqueRoster.length}</strong>{' '}
                participant(s) ·{' '}
                {selectedMetrics.mentoringStartYmd
                  ? `Starts ${formatYmdReadable(selectedMetrics.mentoringStartYmd)}`
                  : 'Set batch end date in Journey to auto-calculate mentoring start'}
              </p>
            </div>

            <div data-tour="mentoring-subtabs" className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex p-1 rounded-2xl bg-slate-100 border border-slate-200 text-xs font-bold">
                {(
                  [
                    { id: 'manage', label: 'Manage', icon: Sliders },
                    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
                    { id: 'reports', label: 'Reports', icon: BarChart3 },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeSubTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveSubTab(tab.id)}
                      className={`px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                        active
                          ? 'bg-white text-indigo-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleExportFullReportCsv}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                Export Full Report CSV
              </button>
            </div>
          </div>

          {/* SUB-TAB 1: MANAGE */}
          {activeSubTab === 'manage' && (
            <div className="space-y-6">
              {/* Cohort Pairing & PDF Card */}
              <div data-tour="mentoring-groups-card" className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      Mentoring Groups, Coach–Coachee Pairs &amp; Schedule PDF
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Configure even-numbered groups (min 10), opt-out exclusions, previous-batch inclusions, and Saturday/Sunday PDF schedules.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeGroups.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const sched = buildDefaultScheduleSettings(
                            selectedMetrics.mentoringStartYmd || undefined,
                            selectedJourney.mentoringSetup?.schedule
                          );
                          exportMentoringSchedulePdf({
                            batchName: selectedBatchMeta.name,
                            groups: activeGroups,
                            schedule: sched,
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-orange-600" />
                        Export Schedule PDF
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowSetupModal(true)}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      {activeGroups.length > 0 ? 'Edit Groups & Exceptions' : 'Setup Groups & Pairs'}
                    </button>
                  </div>
                </div>

                {activeGroups.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
                    <Users className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">
                      No mentoring groups configured for {selectedBatchMeta.name} yet
                    </p>
                    <p className="text-xs text-slate-500">
                      Click <strong>Setup Groups &amp; Pairs</strong> to split the cohort, exclude non-joining participants, or include previous-batch learners.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                      <div className="flex items-center gap-2 overflow-x-auto">
                        {activeGroups.map((g, idx) => {
                          const isSelected = idx === safePreviewIdx;
                          return (
                            <div
                              key={g.id}
                              className={`inline-flex items-center rounded-xl border transition-colors ${
                                isSelected
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setPreviewGroupIdx(idx)}
                                className="px-3.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap"
                              >
                                {g.name} ({g.members.length}/{g.size} seats · {g.pairs.length} pairs)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteGroup(idx)}
                                disabled={savingSetup}
                                title={`Delete ${g.name}`}
                                aria-label={`Delete ${g.name}`}
                                className={`pr-2.5 pl-1 py-1.5 border-l cursor-pointer disabled:opacity-40 transition-colors ${
                                  isSelected
                                    ? 'border-white/20 text-rose-300 hover:text-rose-200'
                                    : 'border-slate-200 text-slate-400 hover:text-rose-600'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {previewGroup && (
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(safePreviewIdx)}
                          disabled={savingSetup}
                          className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete {previewGroup.name}
                        </button>
                      )}
                    </div>

                    {previewGroup && (
                      <div className="border border-slate-200 rounded-2xl overflow-hidden">
                        <div className="overflow-x-auto max-h-64">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500 sticky top-0">
                              <tr>
                                <th className="py-2.5 px-4 w-14">#</th>
                                <th className="py-2.5 px-4">Coach</th>
                                <th className="py-2.5 px-4">Coachee</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {previewGroup.pairs.map((p) => (
                                <tr key={p.pairIndex} className="hover:bg-slate-50/70">
                                  <td className="py-2 px-4 font-mono text-slate-400 font-bold">
                                    {p.pairIndex}
                                  </td>
                                  <td className="py-2 px-4 font-semibold text-slate-900">
                                    {p.coachName}
                                  </td>
                                  <td className="py-2 px-4 font-semibold text-slate-700">
                                    {p.coacheeName}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Participant Deliverables & Credential Tracker */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <GraduationCap className="w-4.5 h-4.5 text-indigo-600" />
                      Participant Deliverables, Oral Assessment &amp; ACC Status
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Track Check-in Form, 25–40m Recording, Verbatim Transcript, Oral Evaluation, Certificate &amp; ACC progress per mentee.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={deliverableSearch}
                        onChange={(e) => setDeliverableSearch(e.target.value)}
                        placeholder="Filter mentee..."
                        className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!progressDirty || savingProgress}
                      onClick={handleSaveDeliverables}
                      className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {savingProgress ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      {progressDirty ? 'Save Deliverable Updates' : 'Saved'}
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse min-w-[880px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                        <tr>
                          <th className="py-3 px-4">Participant</th>
                          <th className="py-3 px-3">Group</th>
                          <th className="py-3 px-3 text-center">Check-in</th>
                          <th className="py-3 px-3 text-center">Recording</th>
                          <th className="py-3 px-3 text-center">Transcript</th>
                          <th className="py-3 px-3">Oral Assessment</th>
                          <th className="py-3 px-3 text-center">Certificate</th>
                          <th className="py-3 px-3">ACC Credential</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredRosterForDeliverables.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              No mentees found in this cohort.
                            </td>
                          </tr>
                        ) : (
                          filteredRosterForDeliverables.map((m) => {
                            const pr = progressDraft[m.id] || {};
                            return (
                              <tr key={m.id} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-4">
                                  <div className="font-bold text-slate-900">{m.name}</div>
                                  <div className="text-[11px] text-slate-400 font-mono">{m.email}</div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[11px]">
                                    {m.groupName}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateDeliverable(m.id, {
                                        checkInConfirmed: !pr.checkInConfirmed,
                                      })
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                      pr.checkInConfirmed
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                        : 'bg-white border-slate-200 text-slate-500'
                                    }`}
                                  >
                                    {pr.checkInConfirmed ? 'Confirmed' : 'Pending'}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateDeliverable(m.id, {
                                        recordingSubmitted: !pr.recordingSubmitted,
                                      })
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                      pr.recordingSubmitted
                                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                                        : 'bg-white border-slate-200 text-slate-500'
                                    }`}
                                  >
                                    {pr.recordingSubmitted ? 'Submitted' : 'Pending'}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateDeliverable(m.id, {
                                        transcriptSubmitted: !pr.transcriptSubmitted,
                                      })
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                      pr.transcriptSubmitted
                                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                                        : 'bg-white border-slate-200 text-slate-500'
                                    }`}
                                  >
                                    {pr.transcriptSubmitted ? 'Submitted' : 'Pending'}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3">
                                  <select
                                    value={pr.oralStatus || 'pending'}
                                    onChange={(e) =>
                                      handleUpdateDeliverable(m.id, {
                                        oralStatus: e.target.value as any,
                                      })
                                    }
                                    className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-800"
                                  >
                                    <option value="pending">Pending</option>
                                    <option value="scheduled">Scheduled</option>
                                    <option value="cleared">Cleared</option>
                                    <option value="reassess">Reassess</option>
                                  </select>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateDeliverable(m.id, {
                                        certificateIssued: !pr.certificateIssued,
                                      })
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                      pr.certificateIssued
                                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                                        : 'bg-white border-slate-200 text-slate-500'
                                    }`}
                                  >
                                    {pr.certificateIssued ? 'Issued' : 'Pending'}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3">
                                  <select
                                    value={pr.accStatus || 'in_progress'}
                                    onChange={(e) =>
                                      handleUpdateDeliverable(m.id, {
                                        accStatus: e.target.value as any,
                                      })
                                    }
                                    className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-800"
                                  >
                                    <option value="in_progress">In Progress</option>
                                    <option value="applied">Applied</option>
                                    <option value="certified">Certified (ACC)</option>
                                  </select>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Mentoring & Credentialing Milestones Checklist */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      Mentoring &amp; Credential Milestones ({selectedMetrics.checklistDone}/
                      {selectedMetrics.checklistTotal})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Synced directly with Journey Phase 4 (Steps 16–27).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {selectedJourney.mentoringChecklist.map((step, idx) => (
                    <div
                      key={step.id}
                      className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 ${
                        step.completed
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : 'bg-slate-50/60 border-slate-200'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {step.dayReference || `Step ${idx + 1}`}
                          </span>
                          {step.completed && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Done
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-900">{step.title}</p>
                        {step.description && (
                          <p className="text-[11px] text-slate-500 line-clamp-2">
                            {step.description}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={savingChecklistId === step.id}
                        onClick={() => handleToggleChecklistStep(step.id)}
                        className={`w-full py-1.5 px-3 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          step.completed
                            ? 'bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                      >
                        {savingChecklistId === step.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : step.completed ? (
                          <RotateCcw className="w-3 h-3" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                        {step.completed ? 'Unmark' : 'Mark Complete'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 2: ATTENDANCE */}
          {activeSubTab === 'attendance' && (
            <MentoringAttendanceModal
              embedded
              batchName={selectedBatchMeta.name}
              mentoringStartDate={selectedMetrics.mentoringStartYmd || undefined}
              participants={selectedBatchParticipants}
              mentoringSetup={selectedJourney.mentoringSetup}
              isSaving={savingAttendance}
              onOpenCohortSetup={() => setShowSetupModal(true)}
              onSave={handleSaveAttendance}
            />
          )}

          {/* SUB-TAB 3: REPORTS */}
          {activeSubTab === 'reports' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Session Attendance Chart */}
                <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-950">
                        {selectedBatchMeta.name} — Session-by-Session Attendance (S1–S9)
                      </h4>
                      <p className="text-xs text-slate-500">
                        Present vs Absent vs Excused headcount across scheduled sessions
                      </p>
                    </div>
                  </div>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={sessionChartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="session" stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="Present" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="Excused" stackId="a" fill="#f59e0b" />
                        <Bar dataKey="Absent" stackId="a" fill="#ef4444" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Deliverable & Credential Progress Breakdown */}
                <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-slate-950">
                      Credential &amp; Evaluation Funnel
                    </h4>
                    <p className="text-xs text-slate-500">
                      Progress from mentoring enrollment to ICF ACC certification
                    </p>
                  </div>
                  <div className="space-y-3 pt-1">
                    {readinessFunnelData.map((row) => {
                      const base = Math.max(1, selectedMetrics.uniqueRoster.length);
                      const pct = Math.min(100, Math.round((row.value / base) * 100));
                      return (
                        <div key={row.name} className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span className="text-slate-700">{row.name}</span>
                            <span className="font-mono text-slate-900">
                              {row.value} / {selectedMetrics.uniqueRoster.length} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${pct}%`, backgroundColor: row.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Cross-Batch Mentoring Summary Report Table */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h4 className="text-base font-bold text-slate-950">
                      Cross-Batch Mentoring &amp; Attendance Report
                    </h4>
                    <p className="text-xs text-slate-500">
                      Cohort-wide snapshot across pairs, attendance rates, submissions, and certifications
                    </p>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse min-w-[820px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                        <tr>
                          <th className="py-3 px-4">Batch</th>
                          <th className="py-3 px-3">Mentoring Start</th>
                          <th className="py-3 px-3">Groups / Pairs</th>
                          <th className="py-3 px-3 text-center">Roster</th>
                          <th className="py-3 px-3 text-center">Sessions</th>
                          <th className="py-3 px-3 text-center">Attendance</th>
                          <th className="py-3 px-3 text-center">Recordings</th>
                          <th className="py-3 px-3 text-center">Oral Cleared</th>
                          <th className="py-3 px-3 text-center">ACC Done</th>
                          <th className="py-3 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {allBatchReports
                          .filter((r) => r.groups.length > 0 || r.marked > 0 || r.uniqueRoster.length > 0)
                          .slice(0, 15)
                          .map((r) => (
                            <tr
                              key={r.batchId}
                              className={
                                r.batchId === selectedBatchMeta.id
                                  ? 'bg-indigo-50/50'
                                  : 'hover:bg-slate-50/60'
                              }
                            >
                              <td className="py-2.5 px-4 font-bold text-slate-900">
                                {r.batchName}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">
                                {r.mentoringStartYmd ? formatYmdReadable(r.mentoringStartYmd) : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 font-medium">
                                {r.groups.length > 0
                                  ? `${r.groups.length} Grp · ${r.totalPairs} Pairs`
                                  : 'Not setup'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800">
                                {r.uniqueRoster.length}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono text-slate-600">
                                {r.sessionsMarkedCount}/9
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold font-mono ${
                                    r.attendanceRate === null
                                      ? 'bg-slate-100 text-slate-500'
                                      : r.attendanceRate >= 80
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {r.attendanceRate !== null ? `${r.attendanceRate}%` : '—'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                                {r.recordingsDone}/{r.uniqueRoster.length}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                                {r.oralCleared}/{r.uniqueRoster.length}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono font-bold text-indigo-700">
                                {r.accCertified}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBatchId(r.batchId);
                                    setActiveSubTab('attendance');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Open
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Cohort Setup Modal */}
      {showSetupModal && selectedBatchMeta && selectedJourney && (
        <MentoringSetupModal
          batchName={selectedBatchMeta.name}
          mentoringStartDate={selectedMetrics?.mentoringStartYmd || undefined}
          participants={selectedBatchParticipants}
          allParticipants={participants}
          initialSetup={selectedJourney.mentoringSetup}
          isSaving={savingSetup}
          onClose={() => setShowSetupModal(false)}
          onSave={handleSaveMentoringSetup}
        />
      )}
    </motion.div>
  );
}

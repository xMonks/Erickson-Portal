import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activityLogger';

export type RequestCategory = 'suggestion' | 'feedback' | 'bug' | 'feature';
export type RequestPriority = 'low' | 'medium' | 'high';
export type RequestStatus = 'pending' | 'in_progress' | 'resolved' | 'dismissed';

export interface PlatformRequestItem {
  id: string;
  createdAt: string;
  updatedAt: string;
  submittedBy: string;
  category: RequestCategory;
  module: string;
  priority: RequestPriority;
  title: string;
  description: string;
  status: RequestStatus;
  adminNote?: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export const USER_REQUESTS_DOC = doc(db, 'settings', 'userRequests');
const MAX_ACTIVE_REQUESTS = 200;

async function archiveOverflowRequests(
  fbDb: any,
  overflow: PlatformRequestItem[],
  actor: string
): Promise<void> {
  if (overflow.length === 0) return;
  const year = new Date().getFullYear();
  const archiveRef = doc(fbDb, 'settings', `userRequestsArchive_${year}`);
  await runTransaction(fbDb, async (tx) => {
    const snap = await tx.get(archiveRef);
    const prev: PlatformRequestItem[] =
      snap.exists() && Array.isArray(snap.data()?.requests)
        ? (snap.data().requests as PlatformRequestItem[])
        : [];
    const seen = new Set(prev.map((r) => r.id));
    const merged = [...overflow.filter((r) => !seen.has(r.id)), ...prev].slice(0, 600);
    tx.set(
      archiveRef,
      { requests: merged, updatedAt: new Date().toISOString(), updatedBy: actor },
      { merge: true }
    );
  });
}

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function submitPlatformRequest(input: {
  submittedBy: string;
  category: RequestCategory;
  module: string;
  priority: RequestPriority;
  title: string;
  description: string;
}): Promise<PlatformRequestItem> {
  const now = new Date().toISOString();
  const item: PlatformRequestItem = {
    id: createRequestId(),
    createdAt: now,
    updatedAt: now,
    submittedBy: input.submittedBy.trim() || 'Member',
    category: input.category,
    module: input.module.trim() || 'General',
    priority: input.priority,
    title: input.title.trim(),
    description: input.description.trim(),
    status: 'pending',
  };

  let overflowToArchive: PlatformRequestItem[] = [];

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(USER_REQUESTS_DOC);
    const existing: PlatformRequestItem[] =
      snap.exists() && Array.isArray(snap.data()?.requests)
        ? (snap.data().requests as PlatformRequestItem[])
        : [];
    const combined = [item, ...existing];
    let kept = combined;
    if (combined.length > MAX_ACTIVE_REQUESTS) {
      // Keep open (pending/in_progress) items plus newest resolved items up to MAX_ACTIVE_REQUESTS
      const activeOpen = combined.filter(
        (r) => r.status === 'pending' || r.status === 'in_progress'
      );
      const closed = combined.filter(
        (r) => r.status !== 'pending' && r.status !== 'in_progress'
      );
      const remainingSlots = Math.max(0, MAX_ACTIVE_REQUESTS - activeOpen.length);
      const keptClosed = closed.slice(0, remainingSlots);
      overflowToArchive = closed.slice(remainingSlots);
      const keptIds = new Set([...activeOpen, ...keptClosed].map((r) => r.id));
      kept = combined.filter((r) => keptIds.has(r.id));
    }
    tx.set(
      USER_REQUESTS_DOC,
      {
        requests: kept,
        updatedAt: now,
        updatedBy: item.submittedBy,
      },
      { merge: true }
    );
  });

  if (overflowToArchive.length > 0) {
    void archiveOverflowRequests(db, overflowToArchive, item.submittedBy);
  }

  void logActivity({
    actor: item.submittedBy,
    area: 'requests',
    action: `Raised ${item.category} request`,
    summary: `${item.submittedBy} submitted "${item.title}" (${item.module} · ${item.priority})`,
    targetId: item.id,
    targetLabel: item.title,
    details: {
      category: item.category,
      module: item.module,
      priority: item.priority,
    },
  });

  return item;
}

export async function updatePlatformRequest(params: {
  id: string;
  status: RequestStatus;
  adminNote?: string;
  actor: string;
}): Promise<void> {
  const now = new Date().toISOString();
  let updatedItem: PlatformRequestItem | undefined;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(USER_REQUESTS_DOC);
    const existing: PlatformRequestItem[] =
      snap.exists() && Array.isArray(snap.data()?.requests)
        ? (snap.data().requests as PlatformRequestItem[])
        : [];

    const next = existing.map((item) => {
      if (item.id !== params.id) return item;
      const isClosed = params.status === 'resolved' || params.status === 'dismissed';
      const cleanedNote = (params.adminNote ?? item.adminNote ?? '').trim();
      updatedItem = {
        ...item,
        status: params.status,
        updatedAt: now,
        ...(cleanedNote ? { adminNote: cleanedNote } : {}),
        ...(isClosed
          ? { resolvedBy: params.actor, resolvedAt: now }
          : { resolvedBy: undefined, resolvedAt: undefined }),
      };
      // Strip undefined fields for Firestore compatibility
      if (!updatedItem.resolvedBy) delete updatedItem.resolvedBy;
      if (!updatedItem.resolvedAt) delete updatedItem.resolvedAt;
      if (!updatedItem.adminNote) delete updatedItem.adminNote;
      return updatedItem;
    });

    tx.set(
      USER_REQUESTS_DOC,
      {
        requests: next,
        updatedAt: now,
        updatedBy: params.actor,
      },
      { merge: true }
    );
  });

  if (updatedItem) {
    void logActivity({
      actor: params.actor,
      area: 'requests',
      action: `Marked request ${params.status.replace('_', ' ')}`,
      summary: `Updated "${updatedItem.title}" (from ${updatedItem.submittedBy}) to ${params.status.replace('_', ' ')}`,
      targetId: updatedItem.id,
      targetLabel: updatedItem.title,
      details: {
        status: params.status,
        submittedBy: updatedItem.submittedBy,
      },
    });
  }
}

export async function deletePlatformRequest(id: string, actor: string): Promise<void> {
  const now = new Date().toISOString();
  let removedTitle = id;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(USER_REQUESTS_DOC);
    const existing: PlatformRequestItem[] =
      snap.exists() && Array.isArray(snap.data()?.requests)
        ? (snap.data().requests as PlatformRequestItem[])
        : [];
    const target = existing.find((r) => r.id === id);
    if (target) removedTitle = target.title;
    const next = existing.filter((r) => r.id !== id);
    tx.set(
      USER_REQUESTS_DOC,
      {
        requests: next,
        updatedAt: now,
        updatedBy: actor,
      },
      { merge: true }
    );
  });

  void logActivity({
    actor,
    area: 'requests',
    action: 'Deleted user request',
    summary: `Deleted user request "${removedTitle}"`,
    targetId: id,
    targetLabel: removedTitle,
  });
}

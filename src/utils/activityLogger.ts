import { doc, runTransaction, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

export type ActivityArea =
  | 'participants'
  | 'email'
  | 'resources'
  | 'budget'
  | 'targets'
  | 'developer'
  | 'auth'
  | 'ai'
  | 'journey'
  | 'requests';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: 'admin' | 'client_partner' | 'system';
  area: ActivityArea;
  action: string;
  summary: string;
  targetId?: string;
  targetLabel?: string;
  details?: Record<string, string | number | boolean>;
}

export interface LogActivityInput {
  actor?: string;
  area: ActivityArea;
  action: string;
  summary: string;
  targetId?: string;
  targetLabel?: string;
  details?: Record<string, string | number | boolean>;
}

const ACTIVITY_LOG_DOC = doc(db, 'settings', 'activityLogs');
const MAX_ACTIVITY_ENTRIES = 400;

function resolveActor(explicitActor?: string): string {
  const candidate = (explicitActor || '').trim();
  if (candidate) return candidate;
  if (typeof window !== 'undefined') {
    const stored = (window.localStorage.getItem('currentUser') || '').trim();
    if (stored) return stored;
  }
  return 'unknown';
}

function resolveActorRole(actor: string): ActivityLogEntry['actorRole'] {
  const lower = actor.toLowerCase();
  if (lower === 'admin' || lower === 'marketing@xmonks.com') return 'admin';
  if (!lower || lower === 'unknown' || lower === 'system') return 'system';
  return 'client_partner';
}

function createLogId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Appends a structured user change event to Firestore `settings/activityLogs`
 * so Developer Config reflects every platform change in real time.
 * Never throws so logging cannot break primary user actions.
 */
export async function logActivity(input: LogActivityInput): Promise<void> {
  try {
    const actor = resolveActor(input.actor);
    const entry: ActivityLogEntry = {
      id: createLogId(),
      timestamp: new Date().toISOString(),
      actor,
      actorRole: resolveActorRole(actor),
      area: input.area,
      action: input.action,
      summary: input.summary,
    };

    if (input.targetId) entry.targetId = input.targetId;
    if (input.targetLabel) entry.targetLabel = input.targetLabel;
    if (input.details && Object.keys(input.details).length > 0) {
      entry.details = input.details;
    }

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ACTIVITY_LOG_DOC);
      const existing: ActivityLogEntry[] =
        snap.exists() && Array.isArray(snap.data().entries)
          ? (snap.data().entries as ActivityLogEntry[])
          : [];
      const nextEntries = [entry, ...existing].slice(0, MAX_ACTIVITY_ENTRIES);
      tx.set(ACTIVITY_LOG_DOC, {
        entries: nextEntries,
        updatedAt: entry.timestamp,
      });
    });
  } catch (err) {
    console.warn('Activity logging failed (non-fatal):', err);
  }
}

/**
 * Clears all stored activity log entries in Firestore.
 */
export async function clearActivityLogs(actor?: string): Promise<void> {
  const resolved = resolveActor(actor);
  const now = new Date().toISOString();
  const clearEntry: ActivityLogEntry = {
    id: createLogId(),
    timestamp: now,
    actor: resolved,
    actorRole: resolveActorRole(resolved),
    area: 'developer',
    action: 'Cleared activity log',
    summary: `${resolved} cleared previous activity log entries`,
  };

  await setDoc(ACTIVITY_LOG_DOC, {
    entries: [clearEntry],
    updatedAt: now,
  });
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query } from 'firebase/firestore';
import { db } from '../firebase';
import type { PortalView } from '../components/Sidebar';
import type { ActivityArea, ActivityLogEntry } from './activityLogger';
import {
  addDaysYmd,
  BatchJourneyRecord,
  DEFAULT_BATCH_RECORDS,
  DEFAULT_REMINDER_DAYS_BEFORE,
  formatYmdReadable,
  getTodayIstYmd,
  resolveBatchJourneyRecord,
  resolveItemReminderYmd,
  resolveItemTargetYmd,
} from '../shared/journeySchedule';
import { matchesClientPartner } from './clientPartner';

export type NotificationKind = 'payment' | 'enrollment' | 'email' | 'reminder' | 'alert' | 'milestone' | 'system';

export interface PortalNotification {
  id: string;
  kind: NotificationKind;
  name: string;
  description: string;
  timeLabel: string;
  timestampMs: number;
  iconBg: string;
  targetView: PortalView;
  isAlert?: boolean;
}

export interface UpcomingMilestonePreview {
  id: string;
  title: string;
  batchName: string;
  targetYmd: string;
  reminderYmd: string | null;
  phaseLabel: string;
  description: string;
}

export function formatRelativeTime(isoOrMs: string | number, nowMs: number = Date.now()): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : new Date(isoOrMs).getTime();
  if (!Number.isFinite(ms)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return `${Math.max(1, diffSec)}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function areaToView(area: ActivityArea): PortalView {
  switch (area) {
    case 'participants':
      return 'participants';
    case 'journey':
      return 'journey';
    case 'resources':
      return 'resources';
    case 'email':
      return 'email';
    case 'budget':
      return 'budget';
    case 'targets':
      return 'targets';
    case 'ai':
      return 'ai';
    case 'developer':
      return 'developer';
    case 'requests':
      return 'requests';
    default:
      return 'dashboard';
  }
}

function classifyActivityEntry(entry: ActivityLogEntry): { kind: NotificationKind; iconBg: string } {
  const text = `${entry.action} ${entry.summary}`.toLowerCase();
  if (text.includes('payment') || text.includes('fee') || text.includes('amount') || text.includes('budget')) {
    return { kind: 'payment', iconBg: '#00C9A7' };
  }
  if (text.includes('reminder')) {
    return { kind: 'reminder', iconBg: '#FFB800' };
  }
  if (text.includes('email') || text.includes('invite') || text.includes('template') || text.includes('welcome')) {
    return { kind: 'email', iconBg: '#1E86FF' };
  }
  if (text.includes('delete') || text.includes('remove') || text.includes('fail') || text.includes('unmark')) {
    return { kind: 'alert', iconBg: '#FF3D71' };
  }
  if (entry.area === 'journey' || text.includes('complete') || text.includes('mentoring')) {
    return { kind: 'milestone', iconBg: '#7C3AED' };
  }
  if (entry.area === 'participants' || text.includes('participant') || text.includes('batch')) {
    return { kind: 'enrollment', iconBg: '#00C9A7' };
  }
  return { kind: 'system', iconBg: '#1E86FF' };
}

export function usePortalNotifications(params: {
  enabled: boolean;
  currentUser?: string;
  allowedViews?: PortalView[];
}) {
  const { enabled, currentUser = 'admin', allowedViews } = params;
  const storageKey = `portal_notif_last_seen_${(currentUser || 'admin').toLowerCase()}`;

  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [recentParticipants, setRecentParticipants] = useState<any[]>([]);
  const [journeysMap, setJourneysMap] = useState<Record<string, BatchJourneyRecord>>({});
  const [roiBatches, setRoiBatches] = useState<Array<{ id: string; name: string; startDate: string; endDate: string }>>([]);
  const [reminderConfig, setReminderConfig] = useState<{ daysBeforeTarget: number; recipientEmail: string }>({
    daysBeforeTarget: DEFAULT_REMINDER_DAYS_BEFORE,
    recipientEmail: 'karan.verma@xmonks.com',
  });
  const [reminderLogs, setReminderLogs] = useState<any[]>([]);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [lastSeenMs, setLastSeenMs] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    const saved = Number(window.localStorage.getItem(storageKey) || '0');
    return Number.isFinite(saved) ? saved : 0;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = Number(window.localStorage.getItem(storageKey) || '0');
    setLastSeenMs(Number.isFinite(saved) ? saved : 0);
  }, [storageKey]);

  const isAdmin = currentUser === 'admin' || currentUser === 'marketing@xMonks.com';
  const isGlobalUser = isAdmin || currentUser === 'Sheena' || currentUser === 'Vikram' || currentUser === 'sheena' || currentUser === 'savneet';

  useEffect(() => {
    if (!enabled) return;

    const unsubLogs = onSnapshot(doc(db, 'settings', 'activityLogs'), (snap) => {
      if (snap.exists() && Array.isArray(snap.data()?.entries)) {
        setActivityLogs(snap.data().entries as ActivityLogEntry[]);
      } else {
        setActivityLogs([]);
      }
    });

    const unsubParticipants = onSnapshot(query(collection(db, 'participants')), (snap) => {
      const list: any[] = [];
      snap.forEach((d) => {
        const raw = d.data();
        if (isGlobalUser || matchesClientPartner(raw.clientPartner, currentUser)) {
          list.push({ id: d.id, ...raw });
        }
      });
      setRecentParticipants(list);
    });

    const unsubJourneys = onSnapshot(doc(db, 'settings', 'batchJourneys'), (snap) => {
      setJourneysMap(snap.exists() ? ((snap.data()?.journeys as Record<string, BatchJourneyRecord>) || {}) : {});
    });

    const unsubRoi = onSnapshot(doc(db, 'settings', 'roiData'), (snap) => {
      const list: Array<{ id: string; name: string; startDate: string; endDate: string }> = snap.exists()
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

    const unsubReminders = onSnapshot(doc(db, 'settings', 'journeyReminders'), (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setReminderConfig({
          daysBeforeTarget:
            typeof d?.config?.daysBeforeTarget === 'number'
              ? d.config.daysBeforeTarget
              : DEFAULT_REMINDER_DAYS_BEFORE,
          recipientEmail: d?.config?.recipientEmail || 'karan.verma@xmonks.com',
        });
        setReminderLogs(Array.isArray(d?.recentLogs) ? d.recentLogs : []);
      }
    });

    return () => {
      unsubLogs();
      unsubParticipants();
      unsubJourneys();
      unsubRoi();
      unsubReminders();
    };
  }, [enabled, currentUser, isGlobalUser]);

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [enabled]);

  const { notifications, upcomingMilestones } = useMemo(() => {
    const items: PortalNotification[] = [];
    const seenIds = new Set<string>();
    const upcoming: UpcomingMilestonePreview[] = [];

    const todayYmd = getTodayIstYmd();
    const horizonYmd = addDaysYmd(todayYmd, 35);
    const nowMs = nowTick;

    // 1. Live Journey milestone & 1-week launch alerts
    const allBatchIds = new Set<string>([
      ...roiBatches.map((b) => b.id),
      ...Object.keys(journeysMap),
    ]);

    allBatchIds.forEach((batchId) => {
      const roi = roiBatches.find((b) => b.id === batchId);
      const saved = journeysMap[batchId];
      const record = resolveBatchJourneyRecord(
        batchId,
        roi?.name || saved?.batchName || `Batch ${batchId}`,
        roi?.startDate,
        roi?.endDate,
        saved
      );

      // Check 1-week pre-launch action window
      if (record.startDate) {
        const triggerYmd = addDaysYmd(record.startDate, -7);
        const welcomeDone = Boolean(record.preChecklist.find((i) => i.id === 'welcome_email')?.completed);
        const calendarDone = Boolean(record.preChecklist.find((i) => i.id === 'calendar_invites')?.completed);
        if (todayYmd >= triggerYmd && todayYmd <= record.startDate && (!welcomeDone || !calendarDone)) {
          const pending = [!welcomeDone && 'Welcome Email', !calendarDone && 'Calendar Invites']
            .filter(Boolean)
            .join(' & ');
          const id = `alert-prelaunch-${batchId}-${triggerYmd}`;
          seenIds.add(id);
          items.push({
            id,
            kind: 'alert',
            name: `${record.batchName} launch window`,
            description: `${pending} pending · Starts ${formatYmdReadable(record.startDate)}`,
            timeLabel: 'Action due',
            timestampMs: nowMs,
            iconBg: '#FF3D71',
            targetView: 'journey',
            isAlert: true,
          });
        }
      }

      (['pre', 'during', 'post', 'mentoring'] as const).forEach((phase) => {
        const list =
          phase === 'pre'
            ? record.preChecklist
            : phase === 'during'
            ? record.duringChecklist
            : phase === 'post'
            ? record.postChecklist
            : record.mentoringChecklist;

        list.forEach((item) => {
          if (item.completed) return;
          const targetYmd = resolveItemTargetYmd(phase, item, record.startDate, record.endDate);
          if (!targetYmd) return;
          const reminderYmd = resolveItemReminderYmd(targetYmd, reminderConfig.daysBeforeTarget);

          if (targetYmd >= todayYmd && targetYmd <= horizonYmd) {
            upcoming.push({
              id: `${batchId}-${phase}-${item.id}`,
              title: item.title,
              batchName: record.batchName,
              targetYmd,
              reminderYmd,
              phaseLabel:
                phase === 'pre'
                  ? 'Pre-Engagement'
                  : phase === 'during'
                  ? 'During Training'
                  : phase === 'post'
                  ? 'Post-Engagement'
                  : 'Mentoring & ACC',
              description: `${record.batchName} · Target ${formatYmdReadable(targetYmd)}${
                reminderYmd ? ` · Reminder ${formatYmdReadable(reminderYmd)}` : ''
              }`,
            });
          }

          if (reminderYmd && reminderYmd === todayYmd) {
            const id = `due-rem-${batchId}-${phase}-${item.id}-${reminderYmd}`;
            if (!seenIds.has(id)) {
              seenIds.add(id);
              items.push({
                id,
                kind: 'reminder',
                name: `Reminder due · ${item.title}`,
                description: `${record.batchName} target ${formatYmdReadable(targetYmd)} → ${reminderConfig.recipientEmail}`,
                timeLabel: 'Today',
                timestampMs: nowMs - 60_000,
                iconBg: '#FFB800',
                targetView: 'journey',
                isAlert: true,
              });
            }
          }
        });
      });
    });

    // 2. Sent reminder logs from journeyReminders
    reminderLogs.slice(0, 12).forEach((log: any) => {
      const ts = new Date(log.sentAt || Date.now()).getTime();
      const id = `remlog-${log.key || `${log.batchId}-${log.itemId}-${log.sentAt}`}`;
      if (seenIds.has(id)) return;
      seenIds.add(id);
      items.push({
        id,
        kind: 'reminder',
        name: `Reminder sent (${log.batchName || `Batch ${log.batchId}`})`,
        description: `${log.itemTitle || 'Milestone'} → ${log.recipient || reminderConfig.recipientEmail}`,
        timeLabel: formatRelativeTime(ts, nowTick),
        timestampMs: ts,
        iconBg: '#FFB800',
        targetView: 'journey',
      });
    });

    // 3. Recent payments & participant enrollments
    const sortedParticipants = [...recentParticipants]
      .filter((p) => p.updatedAt || p.createdAt)
      .sort((a, b) => {
        const ta = new Date(b.updatedAt || b.createdAt || 0).getTime();
        const tb = new Date(a.updatedAt || a.createdAt || 0).getTime();
        return ta - tb;
      })
      .slice(0, 12);

    sortedParticipants.forEach((p) => {
      const fullName = `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.email || 'Participant';
      const ts = new Date(p.updatedAt || p.createdAt || Date.now()).getTime();
      const batchLabel = p.batchNumber ? `Batch ${p.batchNumber}` : 'Unassigned';
      const paid = Number(p.paymentReceived || 0);
      if (paid > 0) {
        const pid = `pay-${p.id}-${paid}`;
        if (!seenIds.has(pid)) {
          seenIds.add(pid);
          items.push({
            id: pid,
            kind: 'payment',
            name: 'Payment received',
            description: `${fullName} · ${batchLabel} · ₹${paid.toLocaleString('en-IN')}`,
            timeLabel: formatRelativeTime(ts, nowTick),
            timestampMs: ts,
            iconBg: '#00C9A7',
            targetView: 'participants',
          });
        }
      } else {
        const eid = `enroll-${p.id}`;
        if (!seenIds.has(eid)) {
          seenIds.add(eid);
          items.push({
            id: eid,
            kind: 'enrollment',
            name: `Participant updated · ${fullName}`,
            description: `${batchLabel}${p.company ? ` · ${p.company}` : ''}${p.clientPartner ? ` · ${p.clientPartner}` : ''}`,
            timeLabel: formatRelativeTime(ts, nowTick),
            timestampMs: ts,
            iconBg: '#1E86FF',
            targetView: 'participants',
          });
        }
      }
    });

    // 4. Platform Activity Log entries
    activityLogs.slice(0, 25).forEach((entry) => {
      const id = `act-${entry.id}`;
      if (seenIds.has(id)) return;
      seenIds.add(id);
      const ts = new Date(entry.timestamp).getTime();
      const { kind, iconBg } = classifyActivityEntry(entry);
      items.push({
        id,
        kind,
        name: entry.action,
        description: `${entry.actor}: ${entry.summary}`,
        timeLabel: formatRelativeTime(ts, nowTick),
        timestampMs: Number.isFinite(ts) ? ts : nowMs,
        iconBg,
        targetView: areaToView(entry.area),
      });
    });

    // Scope filtering (for users like 'sheena' with restricted tabs)
    const scopedItems = allowedViews
      ? items.filter((n) => allowedViews.includes(n.targetView))
      : items;

    scopedItems.sort((a, b) => {
      if (Boolean(a.isAlert) !== Boolean(b.isAlert)) return a.isAlert ? -1 : 1;
      return b.timestampMs - a.timestampMs;
    });

    upcoming.sort((a, b) => a.targetYmd.localeCompare(b.targetYmd));

    return {
      notifications: scopedItems.slice(0, 30),
      upcomingMilestones: upcoming.slice(0, 10),
    };
  }, [activityLogs, recentParticipants, journeysMap, roiBatches, reminderConfig, reminderLogs, allowedViews, nowTick]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.timestampMs > lastSeenMs).length,
    [notifications, lastSeenMs]
  );

  const markAllRead = useCallback(() => {
    const now = Date.now();
    setLastSeenMs(now);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageKey, String(now));
    }
  }, [storageKey]);

  return {
    notifications,
    upcomingMilestones,
    unreadCount,
    lastSeenMs,
    markAllRead,
  };
}

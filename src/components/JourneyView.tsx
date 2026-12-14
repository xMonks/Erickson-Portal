import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  AlertTriangle,
  BellRing,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { PortalView } from './Sidebar';
import { logActivity } from '../utils/activityLogger';

export type JourneyPhase = 'pre' | 'post';

export interface JourneyChecklistItem {
  id: string;
  title: string;
  description?: string;
  phase: JourneyPhase;
  dueOffsetDays?: number;
  actionType?: 'welcome_email' | 'calendar_invites';
  completed: boolean;
  completedAt?: string;
  completedBy?: string;
  notes?: string;
  isDefault?: boolean;
}

export interface BatchJourneyRecord {
  batchId: string;
  batchName: string;
  startDate?: string;
  preChecklist: JourneyChecklistItem[];
  postChecklist: JourneyChecklistItem[];
  batchNotes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

interface ParticipantSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  batchNumber: string;
  clientPartner?: string;
}

interface BatchMeta {
  id: string;
  name: string;
  startDate: string;
  participantCount: number;
}

interface JourneyViewProps {
  currentUser?: string;
  onNavigate?: (view: PortalView) => void;
  allowedViews?: PortalView[];
}

const DEFAULT_BATCH_RECORDS: Array<{ id: string; name: string; startDate: string }> = [
  { id: '66', name: 'Batch 66', startDate: '2026-09-17' },
  { id: '67', name: 'Batch 67', startDate: '2026-09-19' },
  { id: '68', name: 'Batch 68', startDate: '2026-11-26' },
];

const DEFAULT_PRE_ITEMS: Array<Omit<JourneyChecklistItem, 'completed'>> = [
  {
    id: 'welcome_email',
    title: 'Send Welcome Email (1 Week Before Start)',
    description: 'Dispatch official welcome & course details package 7 days prior to batch launch.',
    phase: 'pre',
    dueOffsetDays: -7,
    actionType: 'welcome_email',
    isDefault: true,
  },
  {
    id: 'calendar_invites',
    title: 'Send Calendar Invites (1 Week Before Start)',
    description: 'Add all enrolled batch participants to Google Calendar session events 7 days prior.',
    phase: 'pre',
    dueOffsetDays: -7,
    actionType: 'calendar_invites',
    isDefault: true,
  },
  {
    id: 'whatsapp_prereads',
    title: 'Share Pre-Reads & Cohort Group Onboarding',
    description: 'Confirm WhatsApp cohort setup, participant handbook, and preparatory materials.',
    phase: 'pre',
    dueOffsetDays: -5,
    isDefault: true,
  },
  {
    id: 'zoom_faculty_check',
    title: 'Verify Zoom Credentials & Trainer Readiness',
    description: 'Cross-check Zoom meeting link, passcode, host assignment, and breakout setup.',
    phase: 'pre',
    dueOffsetDays: -2,
    isDefault: true,
  },
  {
    id: 'pre_launch_reminder',
    title: '24-Hour Session Reminder & Final Roster Lock',
    description: 'Send final join instructions and confirm attendance roster before Module 1 Day 1.',
    phase: 'pre',
    dueOffsetDays: -1,
    isDefault: true,
  },
];

const DEFAULT_POST_ITEMS: Array<Omit<JourneyChecklistItem, 'completed'>> = [
  {
    id: 'recordings_resources',
    title: 'Share Session Recordings & Post-Session Kit',
    description: 'Distribute recorded sessions, slide decks, and reflection worksheets after completion.',
    phase: 'post',
    dueOffsetDays: 1,
    isDefault: true,
  },
  {
    id: 'coaching_hours_logged',
    title: 'Record Participant Coaching Hours & Attendance',
    description: 'Update numeric Coaching Hours on participant cards and verify attendance records.',
    phase: 'post',
    dueOffsetDays: 3,
    isDefault: true,
  },
  {
    id: 'feedback_nps',
    title: 'Collect Batch Feedback & NPS Survey',
    description: 'Send feedback form, compile participant testimonials, and log trainer feedback.',
    phase: 'post',
    dueOffsetDays: 5,
    isDefault: true,
  },
  {
    id: 'cmm_tcc_updates',
    title: 'Update CMM / TCC / TLC Status & Certificates',
    description: 'Reflect mentor coaching, completion status, and ICF credential tracking.',
    phase: 'post',
    dueOffsetDays: 7,
    isDefault: true,
  },
  {
    id: 'alumni_followup',
    title: 'Alumni Community Integration & Next-Module Check-in',
    description: 'Follow up for TASC Advanced / alumni community progression and referrals.',
    phase: 'post',
    dueOffsetDays: 14,
    isDefault: true,
  },
];

function buildDefaultChecklist(phase: JourneyPhase): JourneyChecklistItem[] {
  const source = phase === 'pre' ? DEFAULT_PRE_ITEMS : DEFAULT_POST_ITEMS;
  return source.map((item) => ({ ...item, completed: false }));
}

function parseLocalBatchStartDate(dateStr?: string): Date | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const dt = new Date(year, month - 1, day, 9, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatShortDate(date: Date | null): string {
  if (!date) return 'Not set';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getOffsetDate(startDateStr: string | undefined, offsetDays: number | undefined): Date | null {
  if (offsetDays === undefined) return null;
  const start = parseLocalBatchStartDate(startDateStr);
  if (!start) return null;
  return new Date(start.getTime() + offsetDays * 24 * 60 * 60 * 1000);
}

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function getCountdownParts(targetMs: number, nowMs: number): CountdownParts {
  const diff = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

type BatchTimerStatus = 'no_date' | 'upcoming_early' | 'action_window' | 'started';

function evaluateBatchTimer(
  startDateStr: string | undefined,
  nowMs: number,
  preChecklist: JourneyChecklistItem[]
) {
  const startDate = parseLocalBatchStartDate(startDateStr);
  if (!startDate) {
    return {
      status: 'no_date' as BatchTimerStatus,
      startDate: null,
      triggerDate: null,
      countdown: null,
      commsDone: false,
      welcomeDone: false,
      calendarDone: false,
    };
  }

  const startMs = startDate.getTime();
  const triggerMs = startMs - 7 * 24 * 60 * 60 * 1000;
  const triggerDate = new Date(triggerMs);

  const welcomeDone = Boolean(preChecklist.find((i) => i.id === 'welcome_email')?.completed);
  const calendarDone = Boolean(preChecklist.find((i) => i.id === 'calendar_invites')?.completed);
  const commsDone = welcomeDone && calendarDone;

  if (nowMs < triggerMs) {
    return {
      status: 'upcoming_early' as BatchTimerStatus,
      startDate,
      triggerDate,
      countdown: getCountdownParts(triggerMs, nowMs),
      launchCountdown: getCountdownParts(startMs, nowMs),
      commsDone,
      welcomeDone,
      calendarDone,
    };
  }

  if (nowMs < startMs) {
    return {
      status: 'action_window' as BatchTimerStatus,
      startDate,
      triggerDate,
      countdown: getCountdownParts(startMs, nowMs),
      launchCountdown: getCountdownParts(startMs, nowMs),
      commsDone,
      welcomeDone,
      calendarDone,
    };
  }

  const daysSinceStart = Math.max(0, Math.floor((nowMs - startMs) / (24 * 60 * 60 * 1000)));
  return {
    status: 'started' as BatchTimerStatus,
    startDate,
    triggerDate,
    countdown: null,
    daysSinceStart,
    commsDone,
    welcomeDone,
    calendarDone,
  };
}

export default function JourneyView({ currentUser = 'admin', onNavigate, allowedViews }: JourneyViewProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [participants, setParticipants] = useState<ParticipantSummary[]>([]);
  const [roiBatches, setRoiBatches] = useState<Array<{ id: string; name: string; startDate: string }>>([]);
  const [journeysMap, setJourneysMap] = useState<Record<string, BatchJourneyRecord>>({});
  const [calendarLinks, setCalendarLinks] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [batchFilter, setBatchFilter] = useState<'all' | 'upcoming' | 'launched'>('all');
  const [batchSearch, setBatchSearch] = useState('');

  // Editing start date & batch notes
  const [editingStartDate, setEditingStartDate] = useState(false);
  const [startDateInput, setStartDateInput] = useState('');
  const [savingStartDate, setSavingStartDate] = useState(false);

  // Add batch modal
  const [showAddBatchModal, setShowAddBatchModal] = useState(false);
  const [newBatchId, setNewBatchId] = useState('');
  const [newBatchStartDate, setNewBatchStartDate] = useState('');
  const [savingNewBatch, setSavingNewBatch] = useState(false);

  // Custom item inputs per phase
  const [newPreTitle, setNewPreTitle] = useState('');
  const [newPostTitle, setNewPostTitle] = useState('');
  const [savingChecklistKey, setSavingChecklistKey] = useState<string | null>(null);

  // Per-item notes editor
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  // Batch notes editor
  const [batchNoteDraft, setBatchNoteDraft] = useState('');
  const [savingBatchNotes, setSavingBatchNotes] = useState(false);
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  // Dispatch modal for Welcome Email or Calendar Invites (1-week pre-launch action)
  const [dispatchMode, setDispatchMode] = useState<'welcome_email' | 'calendar_invites' | null>(null);
  const [dispatchSender, setDispatchSender] = useState<'gaurav' | 'saurav'>('gaurav');
  const [dispatchCalendarNum, setDispatchCalendarNum] = useState<number>(1);
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchProgress, setDispatchProgress] = useState({ current: 0, total: 0 });
  const [dispatchReport, setDispatchReport] = useState<Array<{ name: string; email: string; status: 'Success' | 'Failed'; error?: string }>>([]);

  // Live 1-second timer tick
  useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Firestore listeners
  useEffect(() => {
    const qParticipants = query(collection(db, 'participants'));
    const unsubParticipants = onSnapshot(qParticipants, (snapshot) => {
      const list: ParticipantSummary[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          firstName: d.firstName || '',
          lastName: d.lastName || '',
          email: d.email || '',
          batchNumber: String(d.batchNumber || '').trim(),
          clientPartner: d.clientPartner || '',
        });
      });
      setParticipants(list);
      setLoading(false);
    });

    const unsubRoi = onSnapshot(doc(db, 'settings', 'roiData'), (snap) => {
      const list: Array<{ id: string; name: string; startDate: string }> = snap.exists()
        ? (snap.data()?.batches || []).map((b: any) => ({
            id: String(b.id || '').trim(),
            name: String(b.name || `Batch ${b.id}`),
            startDate: String(b.startDate || '').trim(),
          }))
        : [];
      DEFAULT_BATCH_RECORDS.forEach((def) => {
        if (!list.some((b) => b.id === def.id)) {
          list.push(def);
        }
      });
      setRoiBatches(list);
    });

    const unsubJourneys = onSnapshot(doc(db, 'settings', 'batchJourneys'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setJourneysMap((data?.journeys as Record<string, BatchJourneyRecord>) || {});
      } else {
        setJourneysMap({});
      }
    });

    const unsubCalendar = onSnapshot(doc(db, 'settings', 'calendarLinks'), (snap) => {
      if (snap.exists()) {
        setCalendarLinks(snap.data());
      }
    });

    return () => {
      unsubParticipants();
      unsubRoi();
      unsubJourneys();
      unsubCalendar();
    };
  }, []);

  // Combine all batches from roiData, batchJourneys, and participants
  const allBatches: BatchMeta[] = useMemo(() => {
    const map = new Map<string, BatchMeta>();

    roiBatches.forEach((b) => {
      if (!b.id) return;
      map.set(b.id, {
        id: b.id,
        name: b.name || `Batch ${b.id}`,
        startDate: b.startDate || '',
        participantCount: 0,
      });
    });

    Object.values(journeysMap).forEach((j: BatchJourneyRecord) => {
      if (!j.batchId) return;
      const existing = map.get(j.batchId);
      map.set(j.batchId, {
        id: j.batchId,
        name: j.batchName || existing?.name || `Batch ${j.batchId}`,
        startDate: j.startDate || existing?.startDate || '',
        participantCount: existing?.participantCount || 0,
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
          participantCount: 1,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const na = parseInt(a.id, 10);
      const nb = parseInt(b.id, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
      return b.id.localeCompare(a.id);
    });
  }, [roiBatches, journeysMap, participants]);

  // Helper to resolve full checklist state for a batch (merging saved record with defaults)
  const getBatchJourney = (batch: BatchMeta): BatchJourneyRecord => {
    const saved = journeysMap[batch.id];
    const preChecklist = saved?.preChecklist?.length ? saved.preChecklist : buildDefaultChecklist('pre');
    const postChecklist = saved?.postChecklist?.length ? saved.postChecklist : buildDefaultChecklist('post');
    return {
      batchId: batch.id,
      batchName: saved?.batchName || batch.name,
      startDate: saved?.startDate || batch.startDate || '',
      preChecklist,
      postChecklist,
      batchNotes: saved?.batchNotes || '',
      updatedAt: saved?.updatedAt,
      updatedBy: saved?.updatedBy,
    };
  };

  // Spotlight: next upcoming batch (prefer any batch inside action_window, then earliest upcoming batch)
  const upcomingBatchesWithTimers = useMemo(() => {
    return allBatches
      .map((batch) => {
        const journey = getBatchJourney(batch);
        const timer = evaluateBatchTimer(journey.startDate, nowMs, journey.preChecklist);
        return { batch, journey, timer };
      })
      .filter((item) => item.timer.status === 'action_window' || item.timer.status === 'upcoming_early')
      .sort((a, b) => {
        const ta = a.timer.startDate?.getTime() || Number.MAX_SAFE_INTEGER;
        const tb = b.timer.startDate?.getTime() || Number.MAX_SAFE_INTEGER;
        return ta - tb;
      });
  }, [allBatches, journeysMap, nowMs]);

  const urgentActionBatches = useMemo(
    () =>
      upcomingBatchesWithTimers.filter(
        (item) => item.timer.status === 'action_window' && !item.timer.commsDone
      ),
    [upcomingBatchesWithTimers]
  );

  const spotlightUpcoming = urgentActionBatches[0] || upcomingBatchesWithTimers[0] || null;

  // Pick initial selected batch intelligently (urgent upcoming -> earliest upcoming -> highest batch number)
  useEffect(() => {
    if (allBatches.length === 0) return;
    if (selectedBatchId && allBatches.some((b) => b.id === selectedBatchId)) return;
    if (spotlightUpcoming) {
      setSelectedBatchId(spotlightUpcoming.batch.id);
    } else {
      setSelectedBatchId(allBatches[0].id);
    }
  }, [allBatches, selectedBatchId, spotlightUpcoming]);

  const filteredBatches = useMemo(() => {
    const search = batchSearch.trim().toLowerCase();
    return allBatches.filter((batch) => {
      const journey = getBatchJourney(batch);
      const timer = evaluateBatchTimer(journey.startDate, nowMs, journey.preChecklist);
      if (batchFilter === 'upcoming' && timer.status !== 'upcoming_early' && timer.status !== 'action_window') {
        return false;
      }
      if (batchFilter === 'launched' && timer.status !== 'started' && timer.status !== 'no_date') {
        return false;
      }
      if (search) {
        const matches =
          batch.name.toLowerCase().includes(search) ||
          batch.id.toLowerCase().includes(search) ||
          (journey.startDate || '').toLowerCase().includes(search);
        if (!matches) return false;
      }
      return true;
    });
  }, [allBatches, journeysMap, batchFilter, batchSearch, nowMs]);

  const selectedBatchMeta = useMemo(
    () => allBatches.find((b) => b.id === selectedBatchId) || null,
    [allBatches, selectedBatchId]
  );

  const selectedJourney = useMemo(() => {
    if (!selectedBatchMeta) return null;
    return getBatchJourney(selectedBatchMeta);
  }, [selectedBatchMeta, journeysMap]);

  const selectedTimer = useMemo(() => {
    if (!selectedJourney) return null;
    return evaluateBatchTimer(selectedJourney.startDate, nowMs, selectedJourney.preChecklist);
  }, [selectedJourney, nowMs]);

  const selectedBatchParticipants = useMemo(() => {
    if (!selectedBatchMeta) return [];
    return participants.filter((p) => p.batchNumber === selectedBatchMeta.id);
  }, [participants, selectedBatchMeta]);

  useEffect(() => {
    if (!selectedJourney) return;
    setBatchNoteDraft(selectedJourney.batchNotes || '');
    setStartDateInput(selectedJourney.startDate || '');
    setEditingStartDate(false);
    setEditingNoteKey(null);
  }, [selectedJourney?.batchId]);

  // Transactional saver for batch journeys
  const mutateBatchJourney = async (
    batchMeta: BatchMeta,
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
      const baseRecord: BatchJourneyRecord = {
        batchId: batchMeta.id,
        batchName: existingBatch?.batchName || batchMeta.name,
        startDate: existingBatch?.startDate ?? batchMeta.startDate ?? '',
        preChecklist: existingBatch?.preChecklist?.length
          ? existingBatch.preChecklist
          : buildDefaultChecklist('pre'),
        postChecklist: existingBatch?.postChecklist?.length
          ? existingBatch.postChecklist
          : buildDefaultChecklist('post'),
        batchNotes: existingBatch?.batchNotes || '',
      };

      const updatedRecord = updater(baseRecord);
      updatedRecord.updatedAt = new Date().toISOString();
      updatedRecord.updatedBy = currentUser;

      existingJourneys[batchMeta.id] = updatedRecord;
      tx.set(
        journeysRef,
        { journeys: existingJourneys, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    });
  };

  // Keep roiData batch startDate in sync when updating or adding a batch
  const syncStartDateToRoiData = async (batchId: string, batchName: string, startDate: string) => {
    const roiRef = doc(db, 'settings', 'roiData');
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roiRef);
      const data = snap.exists() ? snap.data() : {};
      const existingBatches: any[] = Array.isArray(data?.batches) ? [...data.batches] : [];
      const idx = existingBatches.findIndex((b) => String(b.id) === batchId);
      if (idx >= 0) {
        existingBatches[idx] = { ...existingBatches[idx], startDate };
      } else {
        const spendMonth = startDate ? startDate.slice(0, 7) : new Date().toISOString().slice(0, 7);
        existingBatches.push({
          id: batchId,
          name: batchName,
          startDate,
          conversions: { Google: 0, Youtube: 0, Whatsapp: 0, Meta: 0, Linkedin: 0, Openai: 0, OTT: 0 },
          spendMonths: [spendMonth],
        });
      }
      existingBatches.sort((a, b) => (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0));
      tx.set(roiRef, { batches: existingBatches, updatedAt: new Date().toISOString() }, { merge: true });
    });
  };

  const handleToggleChecklistItem = async (phase: JourneyPhase, itemId: string) => {
    if (!selectedBatchMeta || savingChecklistKey) return;
    setSavingChecklistKey(`${phase}:${itemId}`);
    try {
      let toggledItemTitle = itemId;
      let nextCompleted = false;
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const key = phase === 'pre' ? 'preChecklist' : 'postChecklist';
        const updatedList = record[key].map((item) => {
          if (item.id !== itemId) return item;
          toggledItemTitle = item.title;
          nextCompleted = !item.completed;
          return {
            ...item,
            completed: nextCompleted,
            completedAt: nextCompleted ? new Date().toISOString() : '',
            completedBy: nextCompleted ? currentUser : '',
          };
        });
        return { ...record, [key]: updatedList };
      });
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: nextCompleted ? 'Completed journey checklist item' : 'Reopened journey checklist item',
        summary: `${nextCompleted ? 'Checked' : 'Unchecked'} "${toggledItemTitle}" (${phase === 'pre' ? 'Pre-Engagement' : 'Post-Engagement'}) for ${selectedBatchMeta.name}`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
        details: { phase, itemId, completed: nextCompleted },
      });
    } catch (err) {
      console.error('Error toggling journey item:', err);
      alert('Failed to update checklist item.');
    } finally {
      setSavingChecklistKey(null);
    }
  };

  const handleSaveItemNote = async (phase: JourneyPhase, itemId: string) => {
    if (!selectedBatchMeta) return;
    setSavingChecklistKey(`${phase}:${itemId}`);
    try {
      let itemTitle = itemId;
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const key = phase === 'pre' ? 'preChecklist' : 'postChecklist';
        const updatedList = record[key].map((item) => {
          if (item.id !== itemId) return item;
          itemTitle = item.title;
          return { ...item, notes: noteDraft.trim() };
        });
        return { ...record, [key]: updatedList };
      });
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Updated journey item note',
        summary: `Updated note on "${itemTitle}" for ${selectedBatchMeta.name}`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
      });
      setEditingNoteKey(null);
    } catch (err) {
      console.error('Error saving item note:', err);
      alert('Failed to save note.');
    } finally {
      setSavingChecklistKey(null);
    }
  };

  const handleAddChecklistItem = async (phase: JourneyPhase) => {
    if (!selectedBatchMeta) return;
    const rawTitle = (phase === 'pre' ? newPreTitle : newPostTitle).trim();
    if (!rawTitle) return;

    const newItem: JourneyChecklistItem = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: rawTitle,
      phase,
      completed: false,
      isDefault: false,
    };

    setSavingChecklistKey(`${phase}:add`);
    try {
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const key = phase === 'pre' ? 'preChecklist' : 'postChecklist';
        return { ...record, [key]: [...record[key], newItem] };
      });
      if (phase === 'pre') setNewPreTitle('');
      else setNewPostTitle('');
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Added journey checklist step',
        summary: `Added ${phase === 'pre' ? 'Pre-Engagement' : 'Post-Engagement'} step "${rawTitle}" to ${selectedBatchMeta.name}`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
      });
    } catch (err) {
      console.error('Error adding custom step:', err);
      alert('Failed to add checklist item.');
    } finally {
      setSavingChecklistKey(null);
    }
  };

  const handleDeleteChecklistItem = async (phase: JourneyPhase, itemId: string, title: string) => {
    if (!selectedBatchMeta) return;
    if (!window.confirm(`Remove "${title}" from ${selectedBatchMeta.name}?`)) return;
    setSavingChecklistKey(`${phase}:${itemId}`);
    try {
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const key = phase === 'pre' ? 'preChecklist' : 'postChecklist';
        return { ...record, [key]: record[key].filter((item) => item.id !== itemId) };
      });
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Removed journey checklist step',
        summary: `Removed "${title}" from ${selectedBatchMeta.name}`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
      });
    } catch (err) {
      console.error('Error deleting checklist step:', err);
      alert('Failed to remove step.');
    } finally {
      setSavingChecklistKey(null);
    }
  };

  const handleSaveStartDate = async () => {
    if (!selectedBatchMeta) return;
    setSavingStartDate(true);
    try {
      const cleanedDate = startDateInput.trim();
      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        startDate: cleanedDate,
      }));
      if (cleanedDate) {
        await syncStartDateToRoiData(selectedBatchMeta.id, selectedBatchMeta.name, cleanedDate);
      }
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Updated batch start date',
        summary: `Set ${selectedBatchMeta.name} start date to ${cleanedDate || 'cleared'}`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
        details: { startDate: cleanedDate || 'cleared' },
      });
      setEditingStartDate(false);
    } catch (err) {
      console.error('Error saving batch start date:', err);
      alert('Failed to update start date.');
    } finally {
      setSavingStartDate(false);
    }
  };

  const handleSaveBatchNotes = async () => {
    if (!selectedBatchMeta) return;
    setSavingBatchNotes(true);
    try {
      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        batchNotes: batchNoteDraft,
      }));
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Saved batch journey remarks',
        summary: `Updated operational notes for ${selectedBatchMeta.name}`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
      });
      setNotesSavedToast(true);
      setTimeout(() => setNotesSavedToast(false), 2500);
    } catch (err) {
      console.error('Error saving batch notes:', err);
      alert('Failed to save batch notes.');
    } finally {
      setSavingBatchNotes(false);
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = newBatchId.trim().replace(/^batch\s+/i, '');
    if (!cleanId) {
      alert('Please enter a Batch Number (e.g. 70).');
      return;
    }
    const batchName = `Batch ${cleanId}`;
    const cleanDate = newBatchStartDate.trim();
    setSavingNewBatch(true);
    try {
      const meta: BatchMeta = {
        id: cleanId,
        name: batchName,
        startDate: cleanDate,
        participantCount: 0,
      };
      await mutateBatchJourney(meta, (record) => ({
        ...record,
        startDate: cleanDate || record.startDate || '',
      }));
      if (cleanDate) {
        await syncStartDateToRoiData(cleanId, batchName, cleanDate);
      }
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Created batch journey record',
        summary: `Added ${batchName}${cleanDate ? ` starting ${cleanDate}` : ''}`,
        targetId: cleanId,
        targetLabel: batchName,
      });
      setSelectedBatchId(cleanId);
      setShowAddBatchModal(false);
      setNewBatchId('');
      setNewBatchStartDate('');
    } catch (err) {
      console.error('Error creating batch journey:', err);
      alert('Failed to create batch record.');
    } finally {
      setSavingNewBatch(false);
    }
  };

  const openDispatchModal = (mode: 'welcome_email' | 'calendar_invites') => {
    setDispatchReport([]);
    setDispatchProgress({ current: 0, total: 0 });
    setDispatchMode(mode);
  };

  const handleRunBatchDispatch = async () => {
    if (!selectedBatchMeta || !selectedJourney || !dispatchMode) return;
    const recipients = selectedBatchParticipants.filter((p) => Boolean(p.email));
    if (recipients.length === 0) {
      alert(`No participants with email addresses found in ${selectedBatchMeta.name}.`);
      return;
    }

    let tmeid = '';
    let tmsrc = '';
    if (dispatchMode === 'calendar_invites') {
      const link = calendarLinks?.[`link${dispatchCalendarNum}`];
      if (!link) {
        alert(`Calendar Link #${dispatchCalendarNum} is not configured in Developer Config.`);
        return;
      }
      try {
        const url = new URL(link);
        tmeid = url.searchParams.get('tmeid') || '';
        tmsrc = url.searchParams.get('tmsrc') || '';
      } catch {
        alert('Configured calendar link format is invalid.');
        return;
      }
      if (!tmeid) {
        alert('Could not find event ID (tmeid) in the configured calendar link.');
        return;
      }
    }

    setIsDispatching(true);
    setDispatchReport([]);
    setDispatchProgress({ current: 0, total: recipients.length });

    const results: Array<{ name: string; email: string; status: 'Success' | 'Failed'; error?: string }> = [];
    for (let i = 0; i < recipients.length; i++) {
      const p = recipients[i];
      const fullName = `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.email;
      setDispatchProgress({ current: i + 1, total: recipients.length });
      try {
        if (dispatchMode === 'welcome_email') {
          const res = await fetch('/api/send-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientName: fullName,
              clientEmail: p.email,
              isTest: false,
              ccEmail: '',
              senderId: dispatchSender,
              courseDatesPart1: calendarLinks?.courseDatesPart1,
              courseDatesPart2: calendarLinks?.courseDatesPart2,
              courseTimings: calendarLinks?.courseTimings,
              courseTimingNote: calendarLinks?.courseTimingNote,
              batchStartDate: selectedJourney.startDate || calendarLinks?.batchStartDate,
              zoomLink: calendarLinks?.zoomLink,
              zoomMeetingId: calendarLinks?.zoomMeetingId,
              zoomPasscode: calendarLinks?.zoomPasscode,
              zoomButtonLabel: calendarLinks?.zoomButtonLabel,
            }),
          });
          const data = await res.json();
          if (res.ok) {
            results.push({ name: fullName, email: p.email, status: 'Success' });
          } else {
            results.push({ name: fullName, email: p.email, status: 'Failed', error: data.error || 'Failed to send' });
          }
        } else {
          const res = await fetch('/api/add-to-calendar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: p.email,
              eventId: tmeid,
              calendarId: tmsrc || undefined,
            }),
          });
          const data = await res.json();
          if (res.ok) {
            results.push({ name: fullName, email: p.email, status: 'Success' });
          } else {
            results.push({ name: fullName, email: p.email, status: 'Failed', error: data.error || 'Failed to sync' });
          }
        }
      } catch (err: any) {
        results.push({ name: fullName, email: p.email, status: 'Failed', error: err.message || 'Network error' });
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    setDispatchReport(results);
    const successCount = results.filter((r) => r.status === 'Success').length;
    const failedCount = results.length - successCount;

    if (successCount > 0) {
      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        preChecklist: record.preChecklist.map((item) => {
          if (item.id !== dispatchMode) return item;
          const summaryNote = `${dispatchMode === 'welcome_email' ? 'Welcome email' : `Calendar #${dispatchCalendarNum} invite`} sent to ${successCount}/${results.length} participants on ${new Date().toLocaleDateString()}`;
          return {
            ...item,
            completed: true,
            completedAt: new Date().toISOString(),
            completedBy: currentUser,
            notes: item.notes ? `${item.notes} | ${summaryNote}` : summaryNote,
          };
        }),
      }));
    }

    void logActivity({
      actor: currentUser,
      area: 'journey',
      action: dispatchMode === 'welcome_email' ? 'Sent batch welcome emails' : 'Sent batch calendar invites',
      summary: `${dispatchMode === 'welcome_email' ? 'Welcome emails' : `Calendar #${dispatchCalendarNum} invites`} for ${selectedBatchMeta.name}: ${successCount} succeeded, ${failedCount} failed`,
      targetId: selectedBatchMeta.id,
      targetLabel: selectedBatchMeta.name,
      details: { succeeded: successCount, failed: failedCount },
    });

    setIsDispatching(false);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        <p className="text-sm font-medium text-slate-500">Loading Batch Journeys &amp; Timers…</p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      {/* Top Spotlight Countdown & 1-Week Pre-Launch Reminder */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-700 uppercase tracking-wider">
                <ClipboardCheck className="w-3.5 h-3.5" />
                Operations Journey
              </span>
              {urgentActionBatches.length > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-[11px] font-bold text-amber-800 animate-pulse">
                  <BellRing className="w-3.5 h-3.5 text-amber-600" />
                  {urgentActionBatches.length} Batch{urgentActionBatches.length > 1 ? 'es' : ''} in 1-Week Welcome &amp; Calendar Window
                </span>
              )}
            </div>

            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Batch Journey Checklists &amp; Launch Timer
            </h2>
            <p className="text-sm text-slate-500">
              Record Pre-Engagement and Post-Engagement milestones for every cohort and track live 1-week pre-launch countdowns so Welcome Emails and Calendar Invites go out right on time.
            </p>
          </div>

          {/* Live Spotlight Clock Card */}
          {spotlightUpcoming ? (
            <div
              onClick={() => setSelectedBatchId(spotlightUpcoming.batch.id)}
              className={`cursor-pointer rounded-2xl border p-4 sm:p-5 min-w-[300px] transition-all ${
                spotlightUpcoming.timer.status === 'action_window' && !spotlightUpcoming.timer.commsDone
                  ? 'bg-amber-50/80 border-amber-300 hover:border-amber-400'
                  : 'bg-slate-900 text-white border-slate-800 hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                    spotlightUpcoming.timer.status === 'action_window' && !spotlightUpcoming.timer.commsDone
                      ? 'text-amber-800'
                      : 'text-blue-300'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {spotlightUpcoming.timer.status === 'action_window'
                    ? spotlightUpcoming.timer.commsDone
                      ? `${spotlightUpcoming.batch.name} · Launch Countdown`
                      : `${spotlightUpcoming.batch.name} · 1-Week Action Due Now`
                    : `${spotlightUpcoming.batch.name} · 1-Week Trigger In`}
                </span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    spotlightUpcoming.timer.status === 'action_window' && !spotlightUpcoming.timer.commsDone
                      ? 'bg-amber-200/80 text-amber-900'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  Starts {formatShortDate(spotlightUpcoming.timer.startDate)}
                </span>
              </div>

              {spotlightUpcoming.timer.countdown && (
                <div className="grid grid-cols-4 gap-2 text-center my-2">
                  {[
                    { label: 'Days', value: spotlightUpcoming.timer.countdown.days },
                    { label: 'Hrs', value: spotlightUpcoming.timer.countdown.hours },
                    { label: 'Min', value: spotlightUpcoming.timer.countdown.minutes },
                    { label: 'Sec', value: spotlightUpcoming.timer.countdown.seconds },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className={`rounded-xl py-2 px-1 ${
                        spotlightUpcoming.timer.status === 'action_window' && !spotlightUpcoming.timer.commsDone
                          ? 'bg-white border border-amber-200 text-amber-950'
                          : 'bg-white/10 text-white'
                      }`}
                    >
                      <div className="text-lg font-black font-mono leading-none">
                        {unit.label === 'Days' ? unit.value : pad2(unit.value)}
                      </div>
                      <div className="text-[10px] font-semibold opacity-70 mt-1 uppercase">
                        {unit.label}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <p
                className={`text-xs font-medium mt-2 ${
                  spotlightUpcoming.timer.status === 'action_window' && !spotlightUpcoming.timer.commsDone
                    ? 'text-amber-900'
                    : 'text-slate-300'
                }`}
              >
                {spotlightUpcoming.timer.status === 'action_window'
                  ? spotlightUpcoming.timer.commsDone
                    ? 'Welcome Email & Calendar Invites recorded.'
                    : 'Action needed: Send Welcome Email & Calendar Invites (1 week before start).'
                  : `Send Welcome Email & Calendar Invites on ${formatShortDate(spotlightUpcoming.timer.triggerDate)}`}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center space-y-2 min-w-[280px]">
              <Clock className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">No Upcoming Batch Countdown Active</p>
              <p className="text-xs text-slate-500">Set an upcoming start date on a batch below or add a new upcoming batch.</p>
            </div>
          )}
        </div>

        {/* Pending 1-Week Action Alert Strip */}
        {urgentActionBatches.length > 0 && (
          <div className="mt-5 pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-sm text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>1-Week Pre-Launch Window Active:</strong>{' '}
                {urgentActionBatches
                  .map(
                    ({ batch, timer }) =>
                      `${batch.name} (${[!timer.welcomeDone && 'Welcome Email', !timer.calendarDone && 'Calendar Invites'].filter(Boolean).join(' & ')} pending)`
                  )
                  .join(' · ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedBatchId(urgentActionBatches[0].batch.id)}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
            >
              Open {urgentActionBatches[0].batch.name}
            </button>
          </div>
        )}
      </div>

      {/* Main Layout: Batch Selector Left + Active Checklist Workspace Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Batch Roster Sidebar */}
        <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">Batches ({allBatches.length})</h3>
            <button
              type="button"
              onClick={() => setShowAddBatchModal(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Batch
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={batchSearch}
              onChange={(e) => setBatchSearch(e.target.value)}
              placeholder="Search batch or date..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold">
            {([
              { id: 'all', label: 'All' },
              { id: 'upcoming', label: 'Upcoming' },
              { id: 'launched', label: 'Launched' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBatchFilter(tab.id)}
                className={`flex-1 py-1.5 px-2 rounded-lg transition-colors cursor-pointer ${
                  batchFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-0.5">
            {filteredBatches.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No batches match the current filter.
              </div>
            ) : (
              filteredBatches.map((batch) => {
                const journey = getBatchJourney(batch);
                const timer = evaluateBatchTimer(journey.startDate, nowMs, journey.preChecklist);
                const preDone = journey.preChecklist.filter((i) => i.completed).length;
                const postDone = journey.postChecklist.filter((i) => i.completed).length;
                const isSelected = batch.id === selectedBatchId;

                let statusBadge = (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Launched
                  </span>
                );
                if (timer.status === 'action_window' && !timer.commsDone) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      1-Wk Action Due
                    </span>
                  );
                } else if (timer.status === 'action_window' && timer.commsDone) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                      Ready · {timer.countdown?.days}d left
                    </span>
                  );
                } else if (timer.status === 'upcoming_early') {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      T-7d in {timer.countdown?.days}d
                    </span>
                  );
                } else if (timer.status === 'started') {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Launched
                    </span>
                  );
                }

                return (
                  <button
                    key={batch.id}
                    type="button"
                    onClick={() => setSelectedBatchId(batch.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-400 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900">{batch.name}</span>
                      {statusBadge}
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {journey.startDate ? formatShortDate(timer.startDate) : 'Set start date'}
                      </span>
                      <span className="flex items-center gap-1 font-medium text-slate-600">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        {batch.participantCount}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="bg-white/90 rounded-lg px-2 py-1 border border-slate-200/80 flex items-center justify-between">
                        <span className="text-slate-500 font-medium">Pre</span>
                        <span className="font-bold text-blue-700">
                          {preDone}/{journey.preChecklist.length}
                        </span>
                      </div>
                      <div className="bg-white/90 rounded-lg px-2 py-1 border border-slate-200/80 flex items-center justify-between">
                        <span className="text-slate-500 font-medium">Post</span>
                        <span className="font-bold text-emerald-700">
                          {postDone}/{journey.postChecklist.length}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Selected Batch Detail & Pre/Post Checklists */}
        <div className="lg:col-span-8 space-y-6">
          {selectedBatchMeta && selectedJourney && selectedTimer ? (
            <>
              {/* Batch Header & Live Batch Timer */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-xl font-bold text-slate-900">{selectedBatchMeta.name} Journey</h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-slate-500" />
                        {selectedBatchParticipants.length} Participants
                      </span>
                    </div>

                    {/* Inline Start Date Editor */}
                    {editingStartDate ? (
                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <label className="text-xs font-semibold text-slate-600">Batch Start Date:</label>
                        <input
                          type="date"
                          value={startDateInput}
                          onChange={(e) => setStartDateInput(e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-blue-400 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                        <button
                          type="button"
                          onClick={handleSaveStartDate}
                          disabled={savingStartDate}
                          className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
                          title="Save Start Date"
                        >
                          {savingStartDate ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStartDateInput(selectedJourney.startDate || '');
                            setEditingStartDate(false);
                          }}
                          className="p-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 rounded-lg cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 flex-wrap text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Calendar className="w-3.5 h-3.5 text-blue-600" />
                          Start Date:{' '}
                          <strong className="text-slate-800">
                            {selectedJourney.startDate ? formatShortDate(selectedTimer.startDate) : 'Not configured'}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingStartDate(true)}
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          {selectedJourney.startDate ? 'Edit Date' : 'Set Start Date'}
                        </button>
                        {selectedTimer.triggerDate && (
                          <span className="text-slate-400">
                            · 1-Week Pre-Launch Target: <strong className="text-slate-700">{formatShortDate(selectedTimer.triggerDate)}</strong>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quick Operational Dispatch Buttons */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openDispatchModal('welcome_email')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Send Welcome Emails ({selectedBatchParticipants.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => openDispatchModal('calendar_invites')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      Send Calendar Invites ({selectedBatchParticipants.length})
                    </button>
                  </div>
                </div>

                {/* Live Timer Strip for Selected Batch */}
                <div
                  className={`rounded-2xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    selectedTimer.status === 'action_window' && !selectedTimer.commsDone
                      ? 'bg-amber-50 border-amber-200'
                      : selectedTimer.status === 'action_window' || selectedTimer.status === 'upcoming_early'
                      ? 'bg-blue-50/70 border-blue-200'
                      : selectedTimer.status === 'started' || selectedTimer.status === 'no_date'
                      ? 'bg-emerald-50/60 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Clock
                        className={`w-4 h-4 ${
                          selectedTimer.status === 'action_window' && !selectedTimer.commsDone
                            ? 'text-amber-600'
                            : selectedTimer.status === 'started' || selectedTimer.status === 'no_date'
                            ? 'text-emerald-600'
                            : 'text-blue-600'
                        }`}
                      />
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        {selectedTimer.status === 'no_date'
                          ? 'Batch Launched (No Start Date Set)'
                          : selectedTimer.status === 'upcoming_early'
                          ? 'Countdown to 1-Week Pre-Launch Window (Welcome Email & Calendar Invites)'
                          : selectedTimer.status === 'action_window'
                          ? selectedTimer.commsDone
                            ? 'Pre-Launch Comms Complete · Countdown to Batch Start'
                            : '1-Week Window Active — Send Welcome Email & Calendar Invites Now!'
                          : `Batch Launched (${selectedTimer.daysSinceStart} day${selectedTimer.daysSinceStart === 1 ? '' : 's'} since start)`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {selectedTimer.status === 'no_date'
                        ? 'Grouped under Launched. Click "Set Start Date" above if this is a future cohort to activate a 1-week countdown timer.'
                        : selectedTimer.status === 'upcoming_early' && selectedTimer.launchCountdown
                        ? `Trigger opens ${formatShortDate(selectedTimer.triggerDate)} · Batch starts in ${selectedTimer.launchCountdown.days}d ${pad2(selectedTimer.launchCountdown.hours)}h ${pad2(selectedTimer.launchCountdown.minutes)}m.`
                        : selectedTimer.status === 'action_window'
                        ? `Welcome Email: ${selectedTimer.welcomeDone ? 'Sent' : 'Pending'} · Calendar Invites: ${selectedTimer.calendarDone ? 'Sent' : 'Pending'}`
                        : 'Focus shifts to completing the Post-Engagement checklist below.'}
                    </p>
                  </div>

                  {selectedTimer.countdown ? (
                    <div className="flex items-center gap-2 shrink-0 font-mono">
                      {[
                        { l: 'D', v: selectedTimer.countdown.days },
                        { l: 'H', v: pad2(selectedTimer.countdown.hours) },
                        { l: 'M', v: pad2(selectedTimer.countdown.minutes) },
                        { l: 'S', v: pad2(selectedTimer.countdown.seconds) },
                      ].map((box) => (
                        <div
                          key={box.l}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-center min-w-[52px] shadow-2xs"
                        >
                          <div className="text-base font-black text-slate-900 leading-tight">{box.v}</div>
                          <div className="text-[10px] font-bold text-slate-400">{box.l}</div>
                        </div>
                      ))}
                    </div>
                  ) : onNavigate ? (
                    <div className="flex items-center gap-2 shrink-0">
                      {(!allowedViews || allowedViews.includes('participants')) && (
                        <button
                          type="button"
                          onClick={() => onNavigate('participants')}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          Participants <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                      {(!allowedViews || allowedViews.includes('resources')) && (
                        <button
                          type="button"
                          onClick={() => onNavigate('resources')}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          Resources <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Dual Checklists: Pre-Engagement & Post-Engagement */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {(['pre', 'post'] as JourneyPhase[]).map((phase) => {
                  const items = phase === 'pre' ? selectedJourney.preChecklist : selectedJourney.postChecklist;
                  const completedCount = items.filter((i) => i.completed).length;
                  const pct = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
                  const isPre = phase === 'pre';

                  return (
                    <div
                      key={phase}
                      className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between space-y-5"
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                isPre
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {isPre ? 'Before Launch' : 'After Launch'}
                            </span>
                            <h4 className="text-lg font-bold text-slate-900 mt-1">
                              {isPre ? 'Pre-Engagement Checklist' : 'Post-Engagement Checklist'}
                            </h4>
                          </div>
                          <div className="text-right">
                            <p className="text-lg font-black text-slate-900">{pct}%</p>
                            <p className="text-[11px] font-semibold text-slate-500">
                              {completedCount} of {items.length} done
                            </p>
                          </div>
                        </div>

                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              isPre ? 'bg-blue-600' : 'bg-emerald-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        {/* Checklist Items */}
                        <div className="space-y-3">
                          {items.map((item) => {
                            const dueDt = getOffsetDate(selectedJourney.startDate, item.dueOffsetDays);
                            const isBusy = savingChecklistKey === `${phase}:${item.id}`;
                            const noteKey = `${phase}:${item.id}`;
                            const isEditingNote = editingNoteKey === noteKey;
                            const isUrgentWeekItem =
                              item.dueOffsetDays === -7 &&
                              !item.completed &&
                              selectedTimer.status === 'action_window';

                            return (
                              <div
                                key={item.id}
                                className={`p-3.5 rounded-2xl border transition-all ${
                                  item.completed
                                    ? 'bg-slate-50/80 border-slate-200/80'
                                    : isUrgentWeekItem
                                    ? 'bg-amber-50/70 border-amber-300'
                                    : 'bg-white border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                <div className="flex items-start gap-3">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleToggleChecklistItem(phase, item.id)}
                                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                      item.completed
                                        ? isPre
                                          ? 'bg-blue-600 border-blue-600 text-white'
                                          : 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'bg-white border-slate-300 hover:border-blue-500'
                                    }`}
                                    aria-label={`Toggle ${item.title}`}
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : item.completed ? (
                                      <Check className="w-3.5 h-3.5" />
                                    ) : null}
                                  </button>

                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    <div className="flex items-start justify-between gap-2">
                                      <p
                                        className={`text-sm font-semibold leading-snug ${
                                          item.completed ? 'line-through text-slate-400' : 'text-slate-900'
                                        }`}
                                      >
                                        {item.title}
                                      </p>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingNoteKey(isEditingNote ? null : noteKey);
                                            setNoteDraft(item.notes || '');
                                          }}
                                          className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md cursor-pointer"
                                          title="Record note / remark"
                                        >
                                          <MessageSquarePlus className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteChecklistItem(phase, item.id, item.title)}
                                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                          title="Delete step"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {item.description && (
                                      <p className="text-xs text-slate-500 leading-relaxed">{item.description}</p>
                                    )}

                                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                      {dueDt && (
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                            isUrgentWeekItem
                                              ? 'bg-amber-200/80 text-amber-900'
                                              : 'bg-slate-100 text-slate-600'
                                          }`}
                                        >
                                          <Calendar className="w-3 h-3" />
                                          Target: {formatShortDate(dueDt)}
                                        </span>
                                      )}
                                      {item.completed && item.completedBy && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                                          <CheckCircle2 className="w-3 h-3" />
                                          {item.completedBy}
                                          {item.completedAt
                                            ? ` · ${new Date(item.completedAt).toLocaleDateString()}`
                                            : ''}
                                        </span>
                                      )}
                                      {item.actionType === 'welcome_email' && !item.completed && (
                                        <button
                                          type="button"
                                          onClick={() => openDispatchModal('welcome_email')}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold border border-blue-200 cursor-pointer"
                                        >
                                          <Send className="w-3 h-3" />
                                          Send Welcome Email
                                        </button>
                                      )}
                                      {item.actionType === 'calendar_invites' && !item.completed && (
                                        <button
                                          type="button"
                                          onClick={() => openDispatchModal('calendar_invites')}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold border border-emerald-200 cursor-pointer"
                                        >
                                          <CalendarPlus className="w-3 h-3" />
                                          Send Calendar Invites
                                        </button>
                                      )}
                                    </div>

                                    {item.notes && !isEditingNote && (
                                      <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100/80 border border-slate-200 text-xs text-slate-700">
                                        {item.notes}
                                      </div>
                                    )}

                                    {isEditingNote && (
                                      <div className="mt-2 flex items-center gap-1.5">
                                        <input
                                          type="text"
                                          autoFocus
                                          value={noteDraft}
                                          onChange={(e) => setNoteDraft(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              handleSaveItemNote(phase, item.id);
                                            }
                                            if (e.key === 'Escape') setEditingNoteKey(null);
                                          }}
                                          placeholder="Record status note, link, or remarks..."
                                          className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-blue-400 rounded-lg focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleSaveItemNote(phase, item.id)}
                                          className="p-1.5 bg-blue-600 text-white rounded-lg cursor-pointer"
                                          title="Save Note"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingNoteKey(null)}
                                          className="p-1.5 bg-white border border-slate-200 text-slate-600 rounded-lg cursor-pointer"
                                          title="Cancel"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Add Custom Checklist Item */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleAddChecklistItem(phase);
                        }}
                        className="pt-3 border-t border-slate-100 flex gap-2"
                      >
                        <input
                          type="text"
                          value={isPre ? newPreTitle : newPostTitle}
                          onChange={(e) =>
                            isPre ? setNewPreTitle(e.target.value) : setNewPostTitle(e.target.value)
                          }
                          placeholder={
                            isPre ? 'Add Pre-Engagement step...' : 'Add Post-Engagement step...'
                          }
                          className="flex-1 px-3 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                        />
                        <button
                          type="submit"
                          disabled={
                            savingChecklistKey === `${phase}:add` ||
                            !(isPre ? newPreTitle.trim() : newPostTitle.trim())
                          }
                          className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </button>
                      </form>
                    </div>
                  );
                })}
              </div>

              {/* Batch Operational Notes Card */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      {selectedBatchMeta.name} Operational Remarks &amp; Handoff Log
                    </h4>
                    <p className="text-xs text-slate-500">
                      Record cohort-level updates, faculty feedback, special accommodations, or post-batch wrap-up notes.
                    </p>
                  </div>
                  {notesSavedToast && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Saved
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={batchNoteDraft}
                  onChange={(e) => setBatchNoteDraft(e.target.value)}
                  placeholder={`Record pre-engagement / post-engagement notes for ${selectedBatchMeta.name}...`}
                  className="w-full px-3.5 py-2.5 text-sm rounded-2xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-y"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveBatchNotes}
                    disabled={savingBatchNotes}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingBatchNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Save Remarks
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-3">
              <Sparkles className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">Select or Add a Batch</p>
              <p className="text-xs text-slate-500">
                Choose a batch on the left or click Add Batch to begin recording its Pre- &amp; Post-Engagement Journey.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Add Batch Modal */}
      {showAddBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Add Batch Journey</h3>
              <button
                type="button"
                onClick={() => setShowAddBatchModal(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateBatch} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Number</label>
                <input
                  type="text"
                  required
                  value={newBatchId}
                  onChange={(e) => setNewBatchId(e.target.value)}
                  placeholder="e.g. 70"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Start Date (activates 1-week welcome &amp; calendar timer)
                </label>
                <input
                  type="date"
                  value={newBatchStartDate}
                  onChange={(e) => setNewBatchStartDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddBatchModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNewBatch}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingNewBatch && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Create Batch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Dispatch Modal (Welcome Email / Calendar Invites) */}
      {dispatchMode && selectedBatchMeta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 space-y-5 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {dispatchMode === 'welcome_email' ? (
                  <Mail className="w-5 h-5 text-blue-600" />
                ) : (
                  <CalendarPlus className="w-5 h-5 text-emerald-600" />
                )}
                <h3 className="text-lg font-bold text-slate-900">
                  {dispatchMode === 'welcome_email'
                    ? `Send Welcome Emails — ${selectedBatchMeta.name}`
                    : `Send Calendar Invites — ${selectedBatchMeta.name}`}
                </h3>
              </div>
              <button
                type="button"
                disabled={isDispatching}
                onClick={() => setDispatchMode(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto pr-1">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <p>
                  <strong className="text-slate-900">{selectedBatchParticipants.length}</strong> participant(s) in{' '}
                  <strong className="text-slate-900">{selectedBatchMeta.name}</strong> will be processed.
                </p>
                <p>
                  Once dispatched, the corresponding <strong>1-Week Pre-Engagement</strong> checklist item will automatically be marked complete with your user log.
                </p>
              </div>

              {dispatchMode === 'welcome_email' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Sender Profile</label>
                  <select
                    value={dispatchSender}
                    onChange={(e) => setDispatchSender(e.target.value as 'gaurav' | 'saurav')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  >
                    <option value="gaurav">Gaurav Arora (marketing@xmonks.com)</option>
                    <option value="saurav">Saurav Tiwari (saurav@erickson.co.in)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Configured Google Calendar Link</label>
                  <select
                    value={dispatchCalendarNum}
                    onChange={(e) => setDispatchCalendarNum(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  >
                    <option value={1}>Calendar Link 1 (Part I)</option>
                    <option value={2}>Calendar Link 2 (Part II)</option>
                    <option value={3}>Calendar Link 3</option>
                    <option value={4}>Calendar Link 4</option>
                  </select>
                </div>
              )}

              {selectedBatchParticipants.length > 0 && (
                <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 max-h-44 overflow-y-auto">
                  {selectedBatchParticipants.map((p) => (
                    <div key={p.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        {`${p.firstName} ${p.lastName}`.trim() || 'Participant'}
                      </span>
                      <span className="text-slate-500 font-mono">{p.email}</span>
                    </div>
                  ))}
                </div>
              )}

              {isDispatching && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-blue-700">
                    <span>Dispatching…</span>
                    <span>
                      {dispatchProgress.current} / {dispatchProgress.total}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{
                        width: `${dispatchProgress.total ? Math.round((dispatchProgress.current / dispatchProgress.total) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {dispatchReport.length > 0 && (
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs space-y-1.5">
                  <p className="font-bold text-emerald-900">
                    Completed: {dispatchReport.filter((r) => r.status === 'Success').length} succeeded,{' '}
                    {dispatchReport.filter((r) => r.status === 'Failed').length} failed.
                  </p>
                  {dispatchReport
                    .filter((r) => r.status === 'Failed')
                    .map((r) => (
                      <p key={r.email} className="text-rose-700">
                        {r.email}: {r.error}
                      </p>
                    ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isDispatching}
                onClick={() => setDispatchMode(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={isDispatching || selectedBatchParticipants.length === 0}
                onClick={handleRunBatchDispatch}
                className={`px-4 py-2 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  dispatchMode === 'welcome_email'
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isDispatching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : dispatchMode === 'welcome_email' ? (
                  <Send className="w-3.5 h-3.5" />
                ) : (
                  <CalendarPlus className="w-3.5 h-3.5" />
                )}
                {dispatchMode === 'welcome_email' ? 'Send Welcome Emails Now' : 'Send Calendar Invites Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}

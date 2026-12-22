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
  Map as MapIcon,
  LayoutGrid,
  MessageSquarePlus,
  Pencil,
  Plus,
  RotateCcw,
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
import { BorderBeam } from '@/components/ui/border-beam';
import { ShimmerButton } from '@/components/ui/shimmer-button';
import MentoringSetupModal, {
  MentoringAttendanceState,
  MentoringCohortSetup,
} from './MentoringSetupModal';
import MentoringAttendanceModal from './MentoringAttendanceModal';
import JourneyMapCanvas, { DispatchLaunchTarget, MapMilestoneNode } from './JourneyMapCanvas';
import { ALL_BUILTIN_TEMPLATES, buildResourceTemplateHtml } from './ResourcesView';
import {
  EmailTemplateVariables,
  isFullHtmlTemplate,
  renderTemplateSubject,
  ResourceEmailTemplate,
} from '../shared/emailTemplates';
import {
  addDaysYmd,
  buildDefaultChecklist,
  buildReminderKey,
  DEFAULT_BATCH_RECORDS,
  DEFAULT_REMINDER_CONFIG,
  formatYmdReadable,
  getMilestoneEmailAction,
  getPhaseLabel,
  getTodayIstYmd,
  isValidYmd,
  JourneyChecklistItem,
  JourneyPhase,
  JourneyReminderConfig,
  MentoringStageGroup,
  MENTORING_TEMPLATE_VERSION,
  POST_TEMPLATE_VERSION,
  reconcileDuringChecklist,
  reconcileMentoringChecklist,
  reconcilePostChecklist,
  resolveBatchJourneyRecord,
  resolveItemReminderYmd,
  resolveItemTargetYmd,
  resolveLegacyLaunchedCompletion,
  SentReminderRecord,
  ymdToLocalDate,
} from '../shared/journeySchedule';
import type { BatchJourneyRecord as BaseBatchJourneyRecord } from '../shared/journeySchedule';

export type { JourneyChecklistItem, JourneyPhase, MentoringStageGroup, SentReminderRecord };

export type BatchJourneyRecord = BaseBatchJourneyRecord<MentoringCohortSetup>;

interface ParticipantSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  countryCode?: string;
  fullAddress?: string;
  batchNumber: string;
  clientPartner?: string;
}

interface BatchMeta {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  participantCount: number;
}

interface JourneyViewProps {
  currentUser?: string;
  onNavigate?: (view: PortalView) => void;
  allowedViews?: PortalView[];
}

const MENTORING_GOOGLE_FORM_URL = 'https://forms.gle/61KdXWTDTKJXCpHk9';

function buildMentoringEmailHtml(batchName: string, mentoringStartDateStr?: string): string {
  const startInfo = mentoringStartDateStr
    ? `<p style="margin:0 0 14px;color:#1e293b;font-size:14px;"><strong>Batch:</strong> ${batchName} &nbsp;|&nbsp; <strong>Mentoring Start Date:</strong> ${mentoringStartDateStr}</p>`
    : '';

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; line-height: 1.65; max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #312e81 0%, #4338ca 100%); color: #ffffff; padding: 22px 26px;">
        <h2 style="margin: 0; font-size: 20px; font-weight: 700;">Mentoring Journey Communication</h2>
        <p style="margin: 6px 0 0; font-size: 13px; color: #e0e7ff;">Erickson Coaching International (India Team) &amp; xMonks</p>
      </div>
      <div style="padding: 24px 26px; font-size: 14px;">
        ${startInfo}
        <p style="margin: 0 0 12px;">Dear Coaches,</p>
        <p style="margin: 0 0 12px;">I hope you are doing well.</p>
        <p style="margin: 0 0 16px;">We are pleased to begin your mentoring journey. Please find attached the schedule of your upcoming mentoring sessions. Kindly review the schedule and ensure your availability for all sessions.</p>

        <div style="background: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #d97706; border-radius: 10px; padding: 14px 16px; margin: 0 0 18px;">
          <p style="margin: 0 0 8px; font-weight: 700; color: #92400e;">Important – Action Required Before the Mentoring Journey</p>
          <p style="margin: 0 0 8px;">We have attached the <strong>Mentoring Journey &amp; Oral Assessment Requirements</strong> document, which provides complete details about the mentoring journey, attendance, coaching recording and transcript requirements, oral assessment, and reassessment process.</p>
          <p style="margin: 0 0 6px; font-weight: 600;">Before your mentoring journey begins, please:</p>
          <ul style="margin: 0 0 8px; padding-left: 20px;">
            <li>Read the attached Mentoring Journey &amp; Oral Assessment Requirements document carefully.</li>
            <li>Complete the Google Form at least <strong>3 days before</strong> your mentoring start date:<br />
              Google Form: <a href="${MENTORING_GOOGLE_FORM_URL}" target="_blank" style="color: #2563eb; font-weight: 600;">${MENTORING_GOOGLE_FORM_URL}</a>
            </li>
          </ul>
          <p style="margin: 0; font-weight: 600; color: #92400e;">Completion of the form before the start of your mentoring journey is mandatory.</p>
        </div>

        <p style="margin: 0 0 8px; font-weight: 700; color: #0f172a;">A Few Important Reminders</p>
        <ul style="margin: 0 0 16px; padding-left: 20px;">
          <li>The mentoring journey consists of <strong>10 hours of mentoring sessions</strong>, including live coaching, demo observation sessions, and an individual oral assessment/performance evaluation.</li>
          <li>Attendance is mandatory for all sessions as per the assigned schedule.</li>
          <li>For the individual oral assessment, you will need to submit a <strong>25–40 minute complete, unedited audio recording along with a verbatim transcript at least 7 days before your assessment</strong>. Please refer to the attached document for detailed submission guidelines.</li>
          <li>The Erickson certificate will be issued upon completion of the individual session/oral assessment.</li>
        </ul>

        <p style="margin: 0 0 8px; font-weight: 600;">Please also keep the following documents handy for your ACC credentialing journey:</p>
        <ul style="margin: 0 0 16px; padding-left: 20px;">
          <li>Coaching Log</li>
          <li>ICF Core Competencies</li>
          <li>ICF Code of Ethics</li>
        </ul>

        <p style="margin: 0 0 16px;">Calendar invites for all sessions will be shared shortly.</p>

        <div style="background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 10px; padding: 14px 16px; margin: 0 0 18px;">
          <p style="margin: 0 0 6px; font-weight: 700; color: #312e81;">Mentoring Session Joining Details:</p>
          <p style="margin: 0; font-family: Consolas, monospace; font-size: 13px; color: #1e1b4b;">
            <strong>Meeting ID:</strong> 319 114 1277<br />
            <strong>Passcode:</strong> 9HW1GW
          </p>
        </div>

        <p style="margin: 0 0 12px;">We look forward to your active participation and wish you a meaningful and enriching mentoring journey.</p>
        <p style="margin: 0 0 16px; font-weight: 600;">Happy Coaching!</p>

        <div style="border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 13px; color: #334155;">
          <p style="margin: 0 0 4px;">Kind regards,</p>
          <p style="margin: 0; font-weight: 700; color: #0f172a;">Savneet Kaur</p>
          <p style="margin: 0;">8879776996</p>
          <p style="margin: 0;"><a href="mailto:savneet.kaur@xmonks.com" style="color: #2563eb;">savneet.kaur@xmonks.com</a></p>
        </div>
      </div>
    </div>
  `;
}

function parseLocalBatchStartDate(dateStr?: string): Date | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const dt = new Date(year, month - 1, day, 9, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function parseLocalBatchEndDate(dateStr?: string): Date | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const dt = new Date(year, month - 1, day, 21, 30, 0, 0);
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
  preChecklist: JourneyChecklistItem[],
  endDateStr?: string
) {
  const startDate = parseLocalBatchStartDate(startDateStr);
  const endDate = parseLocalBatchEndDate(endDateStr);
  const mentoringStartDate = endDate
    ? new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + 30, 9, 0, 0, 0)
    : null;
  if (!startDate) {
    return {
      status: 'no_date' as BatchTimerStatus,
      startDate: null,
      endDate,
      mentoringStartDate,
      triggerDate: null,
      countdown: null,
      endCountdown: null,
      mentoringCountdown: null,
      mentoringStarted: false,
      isEnded: false,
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
      endDate,
      mentoringStartDate,
      triggerDate,
      countdown: getCountdownParts(triggerMs, nowMs),
      launchCountdown: getCountdownParts(startMs, nowMs),
      endCountdown: null,
      mentoringCountdown: null,
      mentoringStarted: false,
      isEnded: false,
      commsDone,
      welcomeDone,
      calendarDone,
    };
  }

  if (nowMs < startMs) {
    return {
      status: 'action_window' as BatchTimerStatus,
      startDate,
      endDate,
      mentoringStartDate,
      triggerDate,
      countdown: getCountdownParts(startMs, nowMs),
      launchCountdown: getCountdownParts(startMs, nowMs),
      endCountdown: null,
      mentoringCountdown: null,
      mentoringStarted: false,
      isEnded: false,
      commsDone,
      welcomeDone,
      calendarDone,
    };
  }

  const daysSinceStart = Math.max(0, Math.floor((nowMs - startMs) / (24 * 60 * 60 * 1000)));
  const isEnded = Boolean(endDate && nowMs > endDate.getTime());
  const endCountdown = endDate && !isEnded ? getCountdownParts(endDate.getTime(), nowMs) : null;
  const mentoringStarted = Boolean(mentoringStartDate && nowMs >= mentoringStartDate.getTime());
  const mentoringCountdown =
    mentoringStartDate && !mentoringStarted
      ? getCountdownParts(mentoringStartDate.getTime(), nowMs)
      : null;
  return {
    status: 'started' as BatchTimerStatus,
    startDate,
    endDate,
    mentoringStartDate,
    triggerDate,
    countdown: null,
    endCountdown,
    mentoringCountdown,
    mentoringStarted,
    isEnded,
    daysSinceStart,
    commsDone,
    welcomeDone,
    calendarDone,
  };
}

export default function JourneyView({ currentUser = 'admin', onNavigate, allowedViews }: JourneyViewProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [participants, setParticipants] = useState<ParticipantSummary[]>([]);
  const [roiBatches, setRoiBatches] = useState<Array<{ id: string; name: string; startDate: string; endDate: string }>>([]);
  const [journeysMap, setJourneysMap] = useState<Record<string, BatchJourneyRecord>>({});
  const [calendarLinks, setCalendarLinks] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [batchFilter, setBatchFilter] = useState<'all' | 'upcoming' | 'launched'>('all');
  const [batchSearch, setBatchSearch] = useState('');
  const [journeyViewMode, setJourneyViewMode] = useState<'map' | 'cards'>('map');

  // Editing start/end dates & batch notes
  const [editingStartDate, setEditingStartDate] = useState(false);
  const [startDateInput, setStartDateInput] = useState('');
  const [endDateInput, setEndDateInput] = useState('');
  const [savingStartDate, setSavingStartDate] = useState(false);

  // Add batch modal
  const [showAddBatchModal, setShowAddBatchModal] = useState(false);
  const [newBatchId, setNewBatchId] = useState('');
  const [newBatchStartDate, setNewBatchStartDate] = useState('');
  const [newBatchEndDate, setNewBatchEndDate] = useState('');
  const [savingNewBatch, setSavingNewBatch] = useState(false);

  // Custom item inputs per phase
  const [newPreTitle, setNewPreTitle] = useState('');
  const [newDuringTitle, setNewDuringTitle] = useState('');
  const [newPostTitle, setNewPostTitle] = useState('');
  const [newMentoringTitle, setNewMentoringTitle] = useState('');
  const [savingChecklistKey, setSavingChecklistKey] = useState<string | null>(null);

  // Mentoring Cohort Setup Modal, Attendance Modal & Stage Filter
  const [showMentoringSetupModal, setShowMentoringSetupModal] = useState(false);
  const [savingMentoringSetup, setSavingMentoringSetup] = useState(false);
  const [showMentoringAttendanceModal, setShowMentoringAttendanceModal] = useState(false);
  const [savingMentoringAttendance, setSavingMentoringAttendance] = useState(false);
  const [mentoringStageFilter, setMentoringStageFilter] = useState<
    'all' | MentoringStageGroup
  >('all');

  // Per-item notes & custom target date editor
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingCardTargetKey, setEditingCardTargetKey] = useState<string | null>(null);
  const [cardTargetDraft, setCardTargetDraft] = useState('');

  // Email reminders state & modal
  const [reminderConfig, setReminderConfig] = useState<JourneyReminderConfig>(DEFAULT_REMINDER_CONFIG);
  const [sentReminderKeys, setSentReminderKeys] = useState<Record<string, SentReminderRecord>>({});
  const [recentReminderLogs, setRecentReminderLogs] = useState<SentReminderRecord[]>([]);
  const [reminderLastRunAt, setReminderLastRunAt] = useState<string | null>(null);
  const [reminderLastRunSummary, setReminderLastRunSummary] = useState<string | null>(null);
  const [showRemindersModal, setShowRemindersModal] = useState(false);
  const [reminderRecipientDraft, setReminderRecipientDraft] = useState(
    DEFAULT_REMINDER_CONFIG.recipientEmail
  );
  const [reminderCcDraft, setReminderCcDraft] = useState('');
  const [reminderDaysDraft, setReminderDaysDraft] = useState<number>(
    DEFAULT_REMINDER_CONFIG.daysBeforeTarget
  );
  const [reminderEnabledDraft, setReminderEnabledDraft] = useState(true);
  const [savingReminderConfig, setSavingReminderConfig] = useState(false);
  const [runningReminderSweep, setRunningReminderSweep] = useState(false);
  const [sendingReminderKey, setSendingReminderKey] = useState<string | null>(null);
  const [reminderToast, setReminderToast] = useState<string | null>(null);

  // Batch notes editor
  const [batchNoteDraft, setBatchNoteDraft] = useState('');
  const [savingBatchNotes, setSavingBatchNotes] = useState(false);
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  // Dispatch modal for Welcome Email, Calendar Invites, Mentoring Communication, or Resource Emails
  const [dispatchTarget, setDispatchTarget] = useState<DispatchLaunchTarget | null>(null);
  const dispatchMode = dispatchTarget?.mode || null;
  const [dispatchSender, setDispatchSender] = useState<'gaurav' | 'saurav'>('gaurav');
  const [dispatchCalendarNum, setDispatchCalendarNum] = useState<number>(1);
  const [customTemplatesMap, setCustomTemplatesMap] = useState<
    Record<string, Partial<ResourceEmailTemplate>>
  >({});
  const [selectedEmailTemplateId, setSelectedEmailTemplateId] = useState<string>(
    'journey-mentoring-comm'
  );
  const [mentoringSubject, setMentoringSubject] = useState('');
  const [mentoringCc, setMentoringCc] = useState('savneet.kaur@xmonks.com');
  const [mentoringAttachments, setMentoringAttachments] = useState<
    Array<{ filename: string; content: string; encoding: 'base64'; contentType?: string }>
  >([]);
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
          phone: d.phone || '',
          countryCode: d.countryCode || '',
          fullAddress: d.fullAddress || '',
          batchNumber: String(d.batchNumber || '').trim(),
          clientPartner: d.clientPartner || '',
        });
      });
      setParticipants(list);
      setLoading(false);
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

    const unsubCustomTemplates = onSnapshot(doc(db, 'settings', 'customTemplates'), (snap) => {
      if (snap.exists()) {
        setCustomTemplatesMap(
          (snap.data() as Record<string, Partial<ResourceEmailTemplate>>) || {}
        );
      } else {
        setCustomTemplatesMap({});
      }
    });

    const unsubReminders = onSnapshot(doc(db, 'settings', 'journeyReminders'), (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        const cfg: JourneyReminderConfig = {
          enabled: d?.config?.enabled !== undefined ? Boolean(d.config.enabled) : true,
          recipientEmail:
            typeof d?.config?.recipientEmail === 'string' && d.config.recipientEmail.trim()
              ? d.config.recipientEmail.trim()
              : DEFAULT_REMINDER_CONFIG.recipientEmail,
          ccEmail: typeof d?.config?.ccEmail === 'string' ? d.config.ccEmail : '',
          daysBeforeTarget:
            typeof d?.config?.daysBeforeTarget === 'number'
              ? d.config.daysBeforeTarget
              : DEFAULT_REMINDER_CONFIG.daysBeforeTarget,
          senderId: d?.config?.senderId || 'gaurav',
        };
        setReminderConfig(cfg);
        setSentReminderKeys((d?.sentKeys as Record<string, SentReminderRecord>) || {});
        setRecentReminderLogs(Array.isArray(d?.recentLogs) ? d.recentLogs : []);
        setReminderLastRunAt(d?.lastRunAt || null);
        setReminderLastRunSummary(d?.lastRunSummary || null);
      } else {
        setReminderConfig(DEFAULT_REMINDER_CONFIG);
        setSentReminderKeys({});
        setRecentReminderLogs([]);
        setReminderLastRunAt(null);
        setReminderLastRunSummary(null);
      }
    });

    return () => {
      unsubParticipants();
      unsubRoi();
      unsubJourneys();
      unsubCalendar();
      unsubCustomTemplates();
      unsubReminders();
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
        endDate: b.endDate || '',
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
        endDate: j.endDate || existing?.endDate || '',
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
          endDate: '',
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
    const legacyDone = resolveLegacyLaunchedCompletion(saved?.preChecklist, saved?.postChecklist);
    const duringChecklist = reconcileDuringChecklist(saved?.duringChecklist, legacyDone);
    const postChecklist = reconcilePostChecklist(
      saved?.postChecklist,
      saved?.postTemplateVersion,
      legacyDone
    );
    const mentoringChecklist = reconcileMentoringChecklist(
      saved?.mentoringChecklist,
      saved?.mentoringTemplateVersion
    );
    return {
      batchId: batch.id,
      batchName: saved?.batchName || batch.name,
      startDate: saved?.startDate || batch.startDate || '',
      endDate: saved?.endDate || batch.endDate || '',
      preChecklist,
      duringChecklist,
      postChecklist,
      mentoringChecklist,
      mentoringSetup: saved?.mentoringSetup,
      postTemplateVersion: POST_TEMPLATE_VERSION,
      mentoringTemplateVersion: MENTORING_TEMPLATE_VERSION,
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
    return evaluateBatchTimer(
      selectedJourney.startDate,
      nowMs,
      selectedJourney.preChecklist,
      selectedJourney.endDate
    );
  }, [selectedJourney, nowMs]);

  const selectedBatchParticipants = useMemo(() => {
    if (!selectedBatchMeta) return [];
    return participants.filter((p) => p.batchNumber === selectedBatchMeta.id);
  }, [participants, selectedBatchMeta]);

  useEffect(() => {
    if (!selectedJourney) return;
    setBatchNoteDraft(selectedJourney.batchNotes || '');
    setStartDateInput(selectedJourney.startDate || '');
    setEndDateInput(selectedJourney.endDate || '');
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
        { journeys: existingJourneys, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    });
  };

  // Keep roiData batch startDate & endDate in sync when updating or adding a batch
  const syncDatesToRoiData = async (
    batchId: string,
    batchName: string,
    startDate: string,
    endDate: string
  ) => {
    const roiRef = doc(db, 'settings', 'roiData');
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roiRef);
      const data = snap.exists() ? snap.data() : {};
      const existingBatches: any[] = Array.isArray(data?.batches) ? [...data.batches] : [];
      const idx = existingBatches.findIndex((b) => String(b.id) === batchId);
      if (idx >= 0) {
        existingBatches[idx] = {
          ...existingBatches[idx],
          ...(startDate ? { startDate } : {}),
          endDate,
        };
      } else {
        const spendMonth = startDate ? startDate.slice(0, 7) : new Date().toISOString().slice(0, 7);
        existingBatches.push({
          id: batchId,
          name: batchName,
          startDate,
          endDate,
          conversions: { Google: 0, Youtube: 0, Whatsapp: 0, Meta: 0, Linkedin: 0, Openai: 0, OTT: 0 },
          spendMonths: [spendMonth],
        });
      }
      existingBatches.sort((a, b) => (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0));
      tx.set(roiRef, { batches: existingBatches, updatedAt: new Date().toISOString() }, { merge: true });
    });
  };

  const getChecklistKey = (
    phase: JourneyPhase
  ): 'preChecklist' | 'duringChecklist' | 'postChecklist' | 'mentoringChecklist' =>
    phase === 'pre'
      ? 'preChecklist'
      : phase === 'during'
      ? 'duringChecklist'
      : phase === 'post'
      ? 'postChecklist'
      : 'mentoringChecklist';

  const getPhaseDisplayName = (phase: JourneyPhase): string =>
    phase === 'pre'
      ? 'Pre-Engagement'
      : phase === 'during'
      ? 'During Training'
      : phase === 'post'
      ? 'Post-Engagement'
      : 'Mentoring';

  const handleToggleChecklistItem = async (phase: JourneyPhase, itemId: string) => {
    if (!selectedBatchMeta || savingChecklistKey) return;
    setSavingChecklistKey(`${phase}:${itemId}`);
    try {
      let toggledItemTitle = itemId;
      let nextCompleted = false;
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const key = getChecklistKey(phase);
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
        summary: `${nextCompleted ? 'Checked' : 'Unchecked'} "${toggledItemTitle}" (${getPhaseDisplayName(phase)}) for ${selectedBatchMeta.name}`,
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

  const saveItemNoteDirect = async (phase: JourneyPhase, itemId: string, text: string) => {
    if (!selectedBatchMeta) return;
    setSavingChecklistKey(`${phase}:${itemId}`);
    try {
      let itemTitle = itemId;
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const key = getChecklistKey(phase);
        const updatedList = record[key].map((item) => {
          if (item.id !== itemId) return item;
          itemTitle = item.title;
          return { ...item, notes: text.trim() };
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
    } catch (err) {
      console.error('Error saving item note:', err);
      alert('Failed to save note.');
    } finally {
      setSavingChecklistKey(null);
    }
  };

  const handleSaveItemTargetDate = async (
    phase: JourneyPhase,
    itemId: string,
    nextTargetDate: string
  ) => {
    if (!selectedBatchMeta) return;
    const cleaned = nextTargetDate.trim();
    if (cleaned && !isValidYmd(cleaned)) {
      alert('Please select a valid target date.');
      return;
    }
    setSavingChecklistKey(`${phase}:${itemId}`);
    try {
      let itemTitle = itemId;
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const key = getChecklistKey(phase);
        const updatedList = record[key].map((item) => {
          if (item.id !== itemId) return item;
          itemTitle = item.title;
          if (!cleaned) {
            const { targetDate: _removed, ...rest } = item;
            return rest;
          }
          return { ...item, targetDate: cleaned };
        });
        return { ...record, [key]: updatedList };
      });
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Updated checklist item target date',
        summary: cleaned
          ? `Set Target Date for "${itemTitle}" (${selectedBatchMeta.name}) to ${formatYmdReadable(cleaned)}`
          : `Reset Target Date for "${itemTitle}" (${selectedBatchMeta.name}) to automatic batch offset`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
        details: { phase, itemId, targetDate: cleaned || 'auto' },
      });

      // If this new target date already sits inside the -2d reminder window today, trigger sweep right away
      if (cleaned && reminderConfig.enabled) {
        const todayIst = getTodayIstYmd();
        const remYmd = resolveItemReminderYmd(cleaned, reminderConfig.daysBeforeTarget);
        if (remYmd && todayIst >= remYmd && todayIst <= cleaned) {
          void fetch('/api/journey-reminders/run', { method: 'POST' });
        }
      }
    } catch (err) {
      console.error('Error updating item target date:', err);
      alert('Failed to update milestone target date.');
    } finally {
      setSavingChecklistKey(null);
    }
  };

  const handleSendItemReminder = async (
    phase: JourneyPhase,
    itemId: string,
    isTest: boolean = false
  ) => {
    if (!selectedBatchMeta) return;
    const key = `${phase}:${itemId}`;
    setSendingReminderKey(key);
    setReminderToast(null);
    try {
      const resp = await fetch('/api/journey-reminders/send-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batchId: selectedBatchMeta.id,
          phase,
          itemId,
          isTest,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Failed to send reminder email.');
      }
      setReminderToast(data?.message || `Reminder email sent to ${reminderConfig.recipientEmail}.`);
      setTimeout(() => setReminderToast(null), 5000);
    } catch (err: any) {
      alert(err?.message || 'Failed to send reminder email.');
    } finally {
      setSendingReminderKey(null);
    }
  };

  const handleRunRemindersNow = async () => {
    setRunningReminderSweep(true);
    setReminderToast(null);
    try {
      const resp = await fetch('/api/journey-reminders/run', { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || 'Failed to run reminder check.');
      setReminderToast(
        data?.summary ||
          `Checked reminders: ${data?.sentCount || 0} email(s) sent${
            data?.errors?.length ? ` (${data.errors[0]})` : ''
          }.`
      );
    } catch (err: any) {
      alert(err?.message || 'Failed to run reminder check.');
    } finally {
      setRunningReminderSweep(false);
    }
  };

  const handleSaveReminderConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderRecipientDraft.trim().includes('@')) {
      alert('Please enter a valid recipient email address.');
      return;
    }
    setSavingReminderConfig(true);
    try {
      const resp = await fetch('/api/journey-reminders/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: reminderEnabledDraft,
          recipientEmail: reminderRecipientDraft.trim(),
          ccEmail: reminderCcDraft.trim(),
          daysBeforeTarget: reminderDaysDraft,
          senderId: reminderConfig.senderId || 'gaurav',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || 'Failed to save reminder settings.');
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Updated journey email reminder settings',
        summary: `Updated auto-reminder config: -${reminderDaysDraft}d before target → ${reminderRecipientDraft.trim()} (${reminderEnabledDraft ? 'Enabled' : 'Paused'})`,
      });
      setReminderToast('Email reminder settings saved.');
      setTimeout(() => setReminderToast(null), 4000);
    } catch (err: any) {
      alert(err?.message || 'Failed to save reminder settings.');
    } finally {
      setSavingReminderConfig(false);
    }
  };

  const openRemindersModal = () => {
    setReminderRecipientDraft(reminderConfig.recipientEmail);
    setReminderCcDraft(reminderConfig.ccEmail || '');
    setReminderDaysDraft(reminderConfig.daysBeforeTarget);
    setReminderEnabledDraft(reminderConfig.enabled);
    setShowRemindersModal(true);
  };

  // Compute live reminder schedule across all batches for the Reminders Modal
  const allBatchesReminderQueue = useMemo(() => {
    const todayIst = getTodayIstYmd();
    const list: Array<{
      key: string;
      batchId: string;
      batchName: string;
      phase: JourneyPhase;
      item: JourneyChecklistItem;
      targetDate: string;
      reminderDate: string;
      status: 'completed' | 'sent' | 'due_now' | 'scheduled';
      sentAt?: string;
    }> = [];

    const phases: JourneyPhase[] = ['pre', 'during', 'post', 'mentoring'];
    allBatches.forEach((b) => {
      const saved = journeysMap[b.id];
      const journey = resolveBatchJourneyRecord(b.id, b.name, b.startDate, b.endDate, saved);
      phases.forEach((phase) => {
        const items =
          phase === 'pre'
            ? journey.preChecklist
            : phase === 'during'
            ? journey.duringChecklist
            : phase === 'post'
            ? journey.postChecklist
            : journey.mentoringChecklist;
        items.forEach((item) => {
          const targetDate = resolveItemTargetYmd(phase, item, journey.startDate, journey.endDate);
          if (!targetDate) return;
          const reminderDate =
            resolveItemReminderYmd(targetDate, reminderConfig.daysBeforeTarget) || targetDate;
          const key = buildReminderKey(journey.batchId, phase, item.id, targetDate);
          const sent = sentReminderKeys[key];
          if (item.completed && !sent) return; // skip completed items from active reminder queue
          if (!sent && todayIst > targetDate) return; // skip past historical batches
          const status = item.completed
            ? 'completed'
            : sent
            ? 'sent'
            : todayIst >= reminderDate && todayIst <= targetDate
            ? 'due_now'
            : 'scheduled';
          list.push({
            key,
            batchId: journey.batchId,
            batchName: journey.batchName,
            phase,
            item,
            targetDate,
            reminderDate,
            status,
            sentAt: sent?.sentAt,
          });
        });
      });
    });

    const rank: Record<string, number> = { due_now: 0, scheduled: 1, sent: 2, completed: 3 };
    return list.sort(
      (a, b) =>
        (rank[a.status] ?? 9) - (rank[b.status] ?? 9) ||
        a.reminderDate.localeCompare(b.reminderDate)
    );
  }, [allBatches, journeysMap, reminderConfig.daysBeforeTarget, sentReminderKeys]);

  const handleSaveItemNote = async (phase: JourneyPhase, itemId: string) => {
    await saveItemNoteDirect(phase, itemId, noteDraft);
    setEditingNoteKey(null);
  };

  const addCustomChecklistItemDirect = async (phase: JourneyPhase, rawText: string) => {
    if (!selectedBatchMeta) return;
    const rawTitle = rawText.trim();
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
        const key = getChecklistKey(phase);
        return { ...record, [key]: [...record[key], newItem] };
      });
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Added journey checklist step',
        summary: `Added ${getPhaseDisplayName(phase)} step "${rawTitle}" to ${selectedBatchMeta.name}`,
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

  const handleAddChecklistItem = async (phase: JourneyPhase) => {
    const rawTitle =
      phase === 'pre'
        ? newPreTitle
        : phase === 'during'
        ? newDuringTitle
        : phase === 'post'
        ? newPostTitle
        : newMentoringTitle;
    if (!rawTitle.trim()) return;
    await addCustomChecklistItemDirect(phase, rawTitle);
    if (phase === 'pre') setNewPreTitle('');
    else if (phase === 'during') setNewDuringTitle('');
    else if (phase === 'post') setNewPostTitle('');
    else setNewMentoringTitle('');
  };

  const handleDeleteChecklistItem = async (phase: JourneyPhase, itemId: string, title: string) => {
    if (!selectedBatchMeta) return;
    if (!window.confirm(`Remove "${title}" from ${selectedBatchMeta.name}?`)) return;
    setSavingChecklistKey(`${phase}:${itemId}`);
    try {
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const key = getChecklistKey(phase);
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

  const handleSaveMentoringSetup = async (setup: MentoringCohortSetup) => {
    if (!selectedBatchMeta) return;
    setSavingMentoringSetup(true);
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
                      notes: `Configured ${setup.groups.length} group(s): ${groupSummary} · ${totalPairs} Coach/Coachee pairs`,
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
        action: 'Configured mentoring cohort pairs',
        summary: `Saved Mentoring Cohort Setup for ${selectedBatchMeta.name}: ${groupSummary} (${totalPairs} pairs)`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
        details: { groups: setup.groups.length, pairs: totalPairs },
      });
      setShowMentoringSetupModal(false);
    } catch (err) {
      console.error('Error saving mentoring setup:', err);
      alert('Failed to save mentoring cohort setup.');
    } finally {
      setSavingMentoringSetup(false);
    }
  };

  const handleSaveMentoringAttendance = async (attendance: MentoringAttendanceState) => {
    if (!selectedBatchMeta) return;
    setSavingMentoringAttendance(true);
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
      const summaryNote = `Mentoring attendance saved: ${totalPresent}/${totalMarked} present (${ratePct}%) on ${new Date().toLocaleDateString()}`;

      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const existingSetup: MentoringCohortSetup = record.mentoringSetup || {
          groups: [],
        };
        return {
          ...record,
          mentoringSetup: {
            ...existingSetup,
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
                  notes: summaryNote,
                }
              : item
          ),
        };
      });

      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Updated mentoring attendance',
        summary: `Recorded mentoring attendance for ${selectedBatchMeta.name}: ${totalPresent}/${totalMarked} present (${ratePct}%)`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
        details: { present: totalPresent, marked: totalMarked, ratePct },
      });
      setShowMentoringAttendanceModal(false);
    } catch (err) {
      console.error('Error saving mentoring attendance:', err);
      alert('Failed to save mentoring attendance.');
    } finally {
      setSavingMentoringAttendance(false);
    }
  };

  const handleSaveBatchDates = async () => {
    if (!selectedBatchMeta) return;
    const cleanedStart = startDateInput.trim();
    const cleanedEnd = endDateInput.trim();
    if (cleanedStart && cleanedEnd && cleanedEnd < cleanedStart) {
      alert('Batch End Date cannot be earlier than Batch Start Date.');
      return;
    }
    setSavingStartDate(true);
    try {
      await mutateBatchJourney(selectedBatchMeta, (record) => ({
        ...record,
        startDate: cleanedStart,
        endDate: cleanedEnd,
      }));
      if (cleanedStart || cleanedEnd) {
        await syncDatesToRoiData(selectedBatchMeta.id, selectedBatchMeta.name, cleanedStart, cleanedEnd);
      }
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Updated batch dates',
        summary: `Updated ${selectedBatchMeta.name} dates (Start: ${cleanedStart || 'none'}, End: ${cleanedEnd || 'none'})`,
        targetId: selectedBatchMeta.id,
        targetLabel: selectedBatchMeta.name,
        details: { startDate: cleanedStart || 'none', endDate: cleanedEnd || 'none' },
      });
      setEditingStartDate(false);
    } catch (err) {
      console.error('Error saving batch dates:', err);
      alert('Failed to update batch dates.');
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
    const cleanEndDate = newBatchEndDate.trim();
    if (cleanDate && cleanEndDate && cleanEndDate < cleanDate) {
      alert('Batch End Date cannot be earlier than Batch Start Date.');
      return;
    }
    setSavingNewBatch(true);
    try {
      const meta: BatchMeta = {
        id: cleanId,
        name: batchName,
        startDate: cleanDate,
        endDate: cleanEndDate,
        participantCount: 0,
      };
      await mutateBatchJourney(meta, (record) => ({
        ...record,
        startDate: cleanDate || record.startDate || '',
        endDate: cleanEndDate || record.endDate || '',
      }));
      if (cleanDate || cleanEndDate) {
        await syncDatesToRoiData(cleanId, batchName, cleanDate, cleanEndDate);
      }
      void logActivity({
        actor: currentUser,
        area: 'journey',
        action: 'Created batch journey record',
        summary: `Added ${batchName}${cleanDate ? ` (${cleanDate}${cleanEndDate ? ` → ${cleanEndDate}` : ''})` : ''}`,
        targetId: cleanId,
        targetLabel: batchName,
      });
      setSelectedBatchId(cleanId);
      setShowAddBatchModal(false);
      setNewBatchId('');
      setNewBatchStartDate('');
      setNewBatchEndDate('');
    } catch (err) {
      console.error('Error creating batch journey:', err);
      alert('Failed to create batch record.');
    } finally {
      setSavingNewBatch(false);
    }
  };

  const resourceTemplates = useMemo<ResourceEmailTemplate[]>(() => {
    const builtIn = ALL_BUILTIN_TEMPLATES.map((t) =>
      customTemplatesMap[t.id] ? { ...t, ...customTemplatesMap[t.id] } : t
    );
    const builtInIds = new Set(ALL_BUILTIN_TEMPLATES.map((t) => t.id));
    const userCreated = (Object.values(customTemplatesMap) as Array<Partial<ResourceEmailTemplate>>)
      .filter(
        (ct): ct is ResourceEmailTemplate =>
          Boolean(ct?.id && !builtInIds.has(ct.id) && ct.name && ct.content)
      )
      .map((ct) => ({ ...ct, isCustom: true }));
    return [...builtIn, ...userCreated];
  }, [customTemplatesMap]);

  const selectedDispatchTemplate = useMemo(
    () => resourceTemplates.find((t) => t.id === selectedEmailTemplateId) || null,
    [resourceTemplates, selectedEmailTemplateId]
  );

  const buildBatchEmailVars = (firstName = 'Participant', fullName = 'Participant'): EmailTemplateVariables => ({
    firstName,
    fullName,
    batchName: selectedBatchMeta?.name || 'TASC Cohort',
    batchStartDate: selectedJourney?.startDate
      ? formatYmdReadable(selectedJourney.startDate)
      : 'Upcoming',
    batchEndDate: selectedJourney?.endDate
      ? formatYmdReadable(selectedJourney.endDate)
      : 'TBD',
    mentoringStartDate: selectedTimer?.mentoringStartDate
      ? formatShortDate(selectedTimer.mentoringStartDate)
      : '30 days post training',
    zoomLink: calendarLinks?.zoomLink || undefined,
    zoomMeetingId: calendarLinks?.zoomMeetingId || undefined,
    zoomPasscode: calendarLinks?.zoomPasscode || undefined,
    googleFormUrl: MENTORING_GOOGLE_FORM_URL,
  });

  const openDispatchModal = (
    input: DispatchLaunchTarget | 'welcome_email' | 'calendar_invites' | 'mentoring_email'
  ) => {
    const target: DispatchLaunchTarget =
      typeof input === 'string' ? { mode: input } : input;
    setDispatchReport([]);
    setDispatchProgress({ current: 0, total: 0 });
    const vars = buildBatchEmailVars();
    if (target.mode === 'mentoring_email') {
      const defaultId = target.templateId || 'journey-mentoring-comm';
      const tpl = resourceTemplates.find((t) => t.id === defaultId) || resourceTemplates[0];
      setSelectedEmailTemplateId(tpl?.id || defaultId);
      setMentoringSubject(
        tpl
          ? renderTemplateSubject(tpl.subject, vars)
          : `Mentoring Journey Communication — ${selectedBatchMeta?.name || ''}`
      );
      setMentoringCc('savneet.kaur@xmonks.com');
      setMentoringAttachments([]);
    } else if (target.mode === 'welcome_email') {
      const defaultId = target.templateId || 'journey-batch-welcome';
      const tpl = resourceTemplates.find((t) => t.id === defaultId) || resourceTemplates[0];
      setSelectedEmailTemplateId(tpl?.id || '__legacy_welcome__');
      setMentoringSubject(
        tpl
          ? renderTemplateSubject(tpl.subject, vars)
          : `Welcome to ${selectedBatchMeta?.name || 'TASC'}: The Art and Science of Coaching`
      );
      setMentoringCc('');
      setMentoringAttachments([]);
    } else if (target.mode === 'resource_email') {
      const defaultId = target.templateId || resourceTemplates[0]?.id || '';
      const tpl = resourceTemplates.find((t) => t.id === defaultId) || resourceTemplates[0];
      setSelectedEmailTemplateId(tpl?.id || defaultId);
      setMentoringSubject(
        tpl
          ? renderTemplateSubject(tpl.subject, vars)
          : `${target.itemTitle || 'Program Communication'} — ${selectedBatchMeta?.name || ''}`
      );
      setMentoringCc('');
      setMentoringAttachments([]);
    }
    setDispatchTarget(target);
  };

  const handleSelectDispatchTemplate = (nextId: string) => {
    setSelectedEmailTemplateId(nextId);
    if (nextId === '__legacy_welcome__') {
      setMentoringSubject(
        `Welcome: The Art and Science of Coaching (The Essentials Course) — ${selectedBatchMeta?.name || ''}`
      );
      return;
    }
    const tpl = resourceTemplates.find((t) => t.id === nextId);
    if (tpl) {
      setMentoringSubject(renderTemplateSubject(tpl.subject, buildBatchEmailVars()));
    }
  };

  const handleMentoringFilesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from<File>(e.target.files) : [];
    if (files.length === 0) return;
    const loaded: Array<{ filename: string; content: string; encoding: 'base64'; contentType?: string }> = [];
    for (const file of files) {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      loaded.push({
        filename: file.name,
        content: base64,
        encoding: 'base64',
        contentType: file.type || undefined,
      });
    }
    setMentoringAttachments((prev) => [...prev, ...loaded]);
    e.target.value = '';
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
    const isServerBulkTemplateEmail =
      (dispatchMode === 'welcome_email' ||
        dispatchMode === 'mentoring_email' ||
        dispatchMode === 'resource_email') &&
      selectedEmailTemplateId !== '__legacy_welcome__';

    if (isServerBulkTemplateEmail) {
      const bulkEmails = recipients.map((p) => {
        const fullName = `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.email;
        const firstName = p.firstName || fullName;
        const vars = buildBatchEmailVars(firstName, fullName);
        const html = selectedDispatchTemplate
          ? buildResourceTemplateHtml(firstName, selectedDispatchTemplate, vars, [], calendarLinks)
          : buildMentoringEmailHtml(
              selectedBatchMeta.name,
              selectedTimer?.mentoringStartDate ? formatShortDate(selectedTimer.mentoringStartDate) : undefined
            );
        const subject = renderTemplateSubject(
          mentoringSubject.trim() ||
            selectedDispatchTemplate?.subject ||
            `${
              dispatchMode === 'welcome_email'
                ? 'Welcome'
                : dispatchMode === 'mentoring_email'
                ? 'Mentoring Journey Communication'
                : dispatchTarget?.itemTitle || 'Resource Communication'
            } — ${selectedBatchMeta.name}`,
          vars
        );
        return {
          to: p.email,
          name: fullName,
          batch: selectedBatchMeta.name,
          subject,
          html,
        };
      });

      const jobId = `jrn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const unsubJob = onSnapshot(doc(db, 'settings', 'bulkEmailJobs'), (snap) => {
        const job = snap.exists() ? snap.data()?.jobs?.[jobId] : undefined;
        if (!job) return;
        setDispatchProgress({
          current: Math.min(recipients.length, Number(job.processed || 0)),
          total: recipients.length,
        });
      });

      try {
        const res = await fetch('/api/email/bulk-send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobId,
            senderId: dispatchSender,
            cc: mentoringCc.trim() || undefined,
            sharedAttachments: mentoringAttachments.length > 0 ? mentoringAttachments : undefined,
            emails: bulkEmails,
            label: `${selectedBatchMeta.name} · ${
              selectedDispatchTemplate?.name || dispatchTarget?.itemTitle || dispatchMode
            }`,
            actor: currentUser,
            area: 'journey',
          }),
        });
        const data = await res.json().catch(() => ({}));
        const job = data?.job;
        if (job && Array.isArray(job.results)) {
          job.results.forEach((r: any) => {
            results.push({
              name: r.name,
              email: r.email,
              status: r.status === 'delivered' ? 'Success' : 'Failed',
              error: r.error,
            });
          });
        } else {
          const errMsg = data?.error || 'Server bulk dispatch failed';
          bulkEmails.forEach((b) =>
            results.push({ name: b.name, email: b.to, status: 'Failed', error: errMsg })
          );
        }
      } catch (err: any) {
        const errMsg = err?.message || 'Network error';
        bulkEmails.forEach((b) =>
          results.push({ name: b.name, email: b.to, status: 'Failed', error: errMsg })
        );
      } finally {
        unsubJob();
      }
    } else {
      for (let i = 0; i < recipients.length; i++) {
        const p = recipients[i];
        const fullName = `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.email;
        setDispatchProgress({ current: i + 1, total: recipients.length });
        try {
          if (dispatchMode === 'welcome_email' && selectedEmailTemplateId === '__legacy_welcome__') {
            const res = await fetch('/api/send-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientName: fullName,
                clientEmail: p.email,
                isTest: false,
                ccEmail: mentoringCc.trim() || '',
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
    }

    setDispatchReport(results);
    const successCount = results.filter((r) => r.status === 'Success').length;
    const failedCount = results.length - successCount;

    if (successCount > 0) {
      await mutateBatchJourney(selectedBatchMeta, (record) => {
        const targetPhase: JourneyPhase =
          dispatchMode === 'mentoring_email'
            ? 'mentoring'
            : dispatchMode === 'resource_email' && dispatchTarget?.phase
            ? dispatchTarget.phase
            : 'pre';
        const targetItemId =
          dispatchMode === 'mentoring_email'
            ? dispatchTarget?.itemId || 'mentoring_welcome_email'
            : dispatchMode === 'resource_email'
            ? dispatchTarget?.itemId || ''
            : dispatchTarget?.itemId || dispatchMode;
        const dispatchLabel =
          dispatchMode === 'welcome_email'
            ? 'Welcome email'
            : dispatchMode === 'mentoring_email'
            ? 'Mentoring Communication email'
            : dispatchMode === 'resource_email'
            ? `${selectedDispatchTemplate?.name || dispatchTarget?.itemTitle || 'Email'} (${selectedDispatchTemplate?.id || 'resource'})`
            : `Calendar #${dispatchCalendarNum} invite`;
        const summaryNote = `${dispatchLabel} sent to ${successCount}/${results.length} participants on ${new Date().toLocaleDateString()}`;
        const listKey =
          targetPhase === 'pre'
            ? 'preChecklist'
            : targetPhase === 'during'
            ? 'duringChecklist'
            : targetPhase === 'post'
            ? 'postChecklist'
            : 'mentoringChecklist';
        return {
          ...record,
          [listKey]: record[listKey].map((item) =>
            item.id === targetItemId
              ? {
                  ...item,
                  completed: true,
                  completedAt: new Date().toISOString(),
                  completedBy: currentUser,
                  notes: item.notes ? `${item.notes} | ${summaryNote}` : summaryNote,
                }
              : item
          ),
        };
      });
    }

    const activityActionLabel =
      dispatchMode === 'welcome_email'
        ? 'Sent batch welcome emails'
        : dispatchMode === 'mentoring_email'
        ? 'Sent mentoring communication emails'
        : dispatchMode === 'resource_email'
        ? `Sent ${dispatchTarget?.itemTitle || selectedDispatchTemplate?.name || 'resource'} emails`
        : 'Sent batch calendar invites';
    const activitySummaryLabel =
      dispatchMode === 'welcome_email'
        ? 'Welcome emails'
        : dispatchMode === 'mentoring_email'
        ? 'Mentoring communication emails'
        : dispatchMode === 'resource_email'
        ? `${dispatchTarget?.itemTitle || selectedDispatchTemplate?.name || 'Resource'} emails`
        : `Calendar #${dispatchCalendarNum} invites`;

    void logActivity({
      actor: currentUser,
      area: 'journey',
      action: activityActionLabel,
      summary: `${activitySummaryLabel} for ${selectedBatchMeta.name}: ${successCount} succeeded, ${failedCount} failed`,
      targetId: selectedBatchMeta.id,
      targetLabel: selectedBatchMeta.name,
      details: { succeeded: successCount, failed: failedCount, templateId: selectedEmailTemplateId },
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
      <div data-tour="journey-countdown" className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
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
              Record Pre-Engagement, During Training, Post-Engagement, and Mentoring milestones for every cohort and track live 1-week pre-launch countdowns so Welcome Emails and Calendar Invites go out right on time.
            </p>
          </div>

          {/* Live Spotlight Clock Card */}
          {spotlightUpcoming ? (
            <div
              onClick={() => setSelectedBatchId(spotlightUpcoming.batch.id)}
              className={`relative overflow-hidden cursor-pointer rounded-2xl border p-4 sm:p-5 min-w-[300px] transition-all ${
                spotlightUpcoming.timer.status === 'action_window' && !spotlightUpcoming.timer.commsDone
                  ? 'bg-amber-50/80 border-amber-300 hover:border-amber-400'
                  : 'bg-slate-900 text-white border-slate-800 hover:bg-slate-800'
              }`}
            >
              <BorderBeam
                size={180}
                duration={8}
                borderWidth={1.5}
                colorFrom={
                  spotlightUpcoming.timer.status === 'action_window' && !spotlightUpcoming.timer.commsDone
                    ? '#f59e0b'
                    : '#38bdf8'
                }
                colorTo={
                  spotlightUpcoming.timer.status === 'action_window' && !spotlightUpcoming.timer.commsDone
                    ? '#ef4444'
                    : '#818cf8'
                }
              />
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

      {/* Main Layout: Horizontal Batches Strip Above + Full-Width Active Journey Map Workspace Below */}
      <div className="space-y-6">
        {/* Horizontal Batch Roster Strip */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <h3 className="text-base font-bold text-slate-900">Batches ({allBatches.length})</h3>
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

            <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={batchSearch}
                  onChange={(e) => setBatchSearch(e.target.value)}
                  placeholder="Search batch or date..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowAddBatchModal(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Batch
              </button>
            </div>
          </div>

          <div className="flex items-stretch gap-3 overflow-x-auto pb-2 custom-scrollbar">
            {filteredBatches.length === 0 ? (
              <div className="w-full py-6 text-center text-xs text-slate-400">
                No batches match the current filter.
              </div>
            ) : (
              filteredBatches.map((batch) => {
                const journey = getBatchJourney(batch);
                const timer = evaluateBatchTimer(
                  journey.startDate,
                  nowMs,
                  journey.preChecklist,
                  journey.endDate
                );
                const preDone = journey.preChecklist.filter((i) => i.completed).length;
                const duringDone = journey.duringChecklist.filter((i) => i.completed).length;
                const postDone = journey.postChecklist.filter((i) => i.completed).length;
                const mentorDone = journey.mentoringChecklist.filter((i) => i.completed).length;
                const isSelected = batch.id === selectedBatchId;

                let statusBadge = (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                    Launched
                  </span>
                );
                if (timer.status === 'action_window' && !timer.commsDone) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                      1-Wk Action Due
                    </span>
                  );
                } else if (timer.status === 'action_window' && timer.commsDone) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
                      Ready · {timer.countdown?.days}d left
                    </span>
                  );
                } else if (timer.status === 'upcoming_early') {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                      T-7d in {timer.countdown?.days}d
                    </span>
                  );
                } else if (timer.status === 'started') {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                      Launched
                    </span>
                  );
                }

                return (
                  <button
                    key={batch.id}
                    type="button"
                    onClick={() => setSelectedBatchId(batch.id)}
                    className={`w-[235px] shrink-0 text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'bg-blue-50/75 border-blue-500 ring-2 ring-blue-500/15 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900 truncate">{batch.name}</span>
                      {statusBadge}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="flex items-center gap-1 truncate">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {journey.startDate
                          ? `${formatShortDate(timer.startDate)}${journey.endDate ? ` → ${formatShortDate(timer.endDate)}` : ''}`
                          : 'Set start date'}
                      </span>
                      <span className="flex items-center gap-1 font-medium text-slate-600 shrink-0">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        {batch.participantCount}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                      <div className="bg-white/90 rounded-lg px-2 py-1 border border-slate-200/80 flex items-center justify-between">
                        <span className="text-slate-500 font-medium">Pre</span>
                        <span className="font-bold text-blue-700">
                          {preDone}/{journey.preChecklist.length}
                        </span>
                      </div>
                      <div className="bg-white/90 rounded-lg px-2 py-1 border border-slate-200/80 flex items-center justify-between">
                        <span className="text-slate-500 font-medium">During</span>
                        <span className="font-bold text-teal-700">
                          {duringDone}/{journey.duringChecklist.length}
                        </span>
                      </div>
                      <div className="bg-white/90 rounded-lg px-2 py-1 border border-slate-200/80 flex items-center justify-between">
                        <span className="text-slate-500 font-medium">Post</span>
                        <span className="font-bold text-emerald-700">
                          {postDone}/{journey.postChecklist.length}
                        </span>
                      </div>
                      <div className="bg-white/90 rounded-lg px-2 py-1 border border-slate-200/80 flex items-center justify-between">
                        <span className="text-slate-500 font-medium">Mentor</span>
                        <span className="font-bold text-indigo-700">
                          {mentorDone}/{journey.mentoringChecklist.length}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Selected Batch Detail & Full-Width Journey Maps */}
        <div className="min-w-0 space-y-6">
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

                    {/* Inline Start & End Date Editor */}
                    {editingStartDate ? (
                      <div className="flex items-center gap-2.5 flex-wrap pt-1">
                        <div className="flex items-center gap-1.5">
                          <label className="text-xs font-semibold text-slate-600">Start:</label>
                          <input
                            type="date"
                            value={startDateInput}
                            onChange={(e) => setStartDateInput(e.target.value)}
                            className="px-2.5 py-1 rounded-lg border border-blue-400 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="text-xs font-semibold text-slate-600">End:</label>
                          <input
                            type="date"
                            value={endDateInput}
                            min={startDateInput || undefined}
                            onChange={(e) => setEndDateInput(e.target.value)}
                            className="px-2.5 py-1 rounded-lg border border-blue-400 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleSaveBatchDates}
                          disabled={savingStartDate}
                          className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
                          title="Save Batch Dates"
                        >
                          {savingStartDate ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStartDateInput(selectedJourney.startDate || '');
                            setEndDateInput(selectedJourney.endDate || '');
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
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          · End Date:{' '}
                          <strong className="text-slate-800">
                            {selectedJourney.endDate ? formatShortDate(selectedTimer.endDate) : 'Not set'}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setStartDateInput(selectedJourney.startDate || '');
                            setEndDateInput(selectedJourney.endDate || '');
                            setEditingStartDate(true);
                          }}
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          {selectedJourney.startDate || selectedJourney.endDate ? 'Edit Dates' : 'Set Dates'}
                        </button>
                        {selectedTimer.triggerDate && (
                          <span className="text-slate-400">
                            · 1-Week Pre-Launch Target: <strong className="text-slate-700">{formatShortDate(selectedTimer.triggerDate)}</strong>
                          </span>
                        )}
                        {selectedTimer.mentoringStartDate && (
                          <span className="text-slate-400">
                            · Mentoring Starts: <strong className="text-indigo-700">{formatShortDate(selectedTimer.mentoringStartDate)}</strong>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quick Operational Dispatch Buttons + Email Reminders + Map/Cards View Toggle */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={openRemindersModal}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        reminderConfig.enabled
                          ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
                          : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-600'
                      }`}
                      title={`Automated email reminders (-${reminderConfig.daysBeforeTarget}d before target) → ${reminderConfig.recipientEmail}`}
                    >
                      <BellRing className="w-3.5 h-3.5 text-amber-600" />
                      <span>
                        Email Reminders (-{reminderConfig.daysBeforeTarget}d →{' '}
                        {reminderConfig.recipientEmail})
                      </span>
                      {allBatchesReminderQueue.filter((q) => q.status === 'due_now').length > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-black">
                          {allBatchesReminderQueue.filter((q) => q.status === 'due_now').length} Due
                        </span>
                      )}
                    </button>

                    <div data-tour="journey-map" className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setJourneyViewMode('map')}
                        className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          journeyViewMode === 'map'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <MapIcon className="w-3.5 h-3.5 text-sky-600" />
                        Island Map
                      </button>
                      <button
                        type="button"
                        onClick={() => setJourneyViewMode('cards')}
                        className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          journeyViewMode === 'cards'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5 text-indigo-600" />
                        Checklist Cards
                      </button>
                    </div>
                    <ShimmerButton
                      type="button"
                      onClick={() => openDispatchModal('welcome_email')}
                      background="linear-gradient(135deg, #2563eb 0%, #4338ca 100%)"
                      shimmerColor="#e0f2fe"
                      borderRadius="12px"
                      className="px-3.5 py-2 text-xs font-semibold gap-1.5 shadow-xs"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Send Welcome Emails ({selectedBatchParticipants.length})
                    </ShimmerButton>
                    <button
                      type="button"
                      onClick={() => openDispatchModal('calendar_invites')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      Send Calendar Invites ({selectedBatchParticipants.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMentoringAttendanceModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5 text-emerald-300" />
                      Mentoring Attendance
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
                          : selectedTimer.endCountdown
                          ? `Batch In Progress · Ends ${formatShortDate(selectedTimer.endDate)}`
                          : selectedTimer.isEnded && selectedTimer.mentoringCountdown
                          ? `Batch Completed · Mentoring Starts in ${selectedTimer.mentoringCountdown.days}d (${formatShortDate(selectedTimer.mentoringStartDate)})`
                          : selectedTimer.isEnded && selectedTimer.mentoringStarted
                          ? `Mentoring Active (Started ${formatShortDate(selectedTimer.mentoringStartDate)})`
                          : selectedTimer.isEnded
                          ? `Batch Completed (${formatShortDate(selectedTimer.endDate)})`
                          : `Batch Launched (${selectedTimer.daysSinceStart} day${selectedTimer.daysSinceStart === 1 ? '' : 's'} since start)`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {selectedTimer.status === 'no_date'
                        ? 'Grouped under Launched. Click "Set Dates" above if this is a future cohort to activate a 1-week countdown timer.'
                        : selectedTimer.status === 'upcoming_early' && selectedTimer.launchCountdown
                        ? `Trigger opens ${formatShortDate(selectedTimer.triggerDate)} · Batch starts in ${selectedTimer.launchCountdown.days}d ${pad2(selectedTimer.launchCountdown.hours)}h ${pad2(selectedTimer.launchCountdown.minutes)}m.`
                        : selectedTimer.status === 'action_window'
                        ? `Welcome Email: ${selectedTimer.welcomeDone ? 'Sent' : 'Pending'} · Calendar Invites: ${selectedTimer.calendarDone ? 'Sent' : 'Pending'}`
                        : selectedTimer.endCountdown
                        ? `Ends on ${formatShortDate(selectedTimer.endDate)}${selectedTimer.mentoringStartDate ? ` · Mentoring starts 30 days later on ${formatShortDate(selectedTimer.mentoringStartDate)}` : ''}.`
                        : selectedTimer.isEnded && selectedTimer.mentoringCountdown
                        ? `Batch ended ${formatShortDate(selectedTimer.endDate)} — Mentoring starts 30 days post-completion on ${formatShortDate(selectedTimer.mentoringStartDate)}.`
                        : selectedTimer.isEnded && selectedTimer.mentoringStarted
                        ? `Mentoring began 30 days after batch completion (${formatShortDate(selectedTimer.mentoringStartDate)}).`
                        : selectedTimer.isEnded
                        ? `Ended ${formatShortDate(selectedTimer.endDate)}. Complete any remaining Post-Engagement milestones below.`
                        : 'Focus shifts to completing the Post-Engagement checklist below.'}
                    </p>
                  </div>

                  {onNavigate && (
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
                  )}
                </div>
              </div>

              {reminderToast && (
                <div className="px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-emerald-600" />
                    {reminderToast}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReminderToast(null)}
                    className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {journeyViewMode === 'map' ? (
                <JourneyMapCanvas
                  batchName={selectedBatchMeta.name}
                  startDate={selectedJourney.startDate}
                  endDate={selectedJourney.endDate}
                  mentoringStartDate={selectedTimer.mentoringStartDate}
                  nodes={(() => {
                    const combined: Array<{ phase: JourneyPhase; item: JourneyChecklistItem }> = [
                      ...selectedJourney.preChecklist.map((item) => ({ phase: 'pre' as const, item })),
                      ...selectedJourney.duringChecklist.map((item) => ({ phase: 'during' as const, item })),
                      ...selectedJourney.postChecklist.map((item) => ({ phase: 'post' as const, item })),
                      ...selectedJourney.mentoringChecklist.map((item) => ({ phase: 'mentoring' as const, item })),
                    ];
                    return combined.map(({ phase, item }, index): MapMilestoneNode => {
                      const targetYmd = resolveItemTargetYmd(
                        phase,
                        item,
                        selectedJourney.startDate,
                        selectedJourney.endDate
                      );
                      const reminderYmd = resolveItemReminderYmd(
                        targetYmd,
                        reminderConfig.daysBeforeTarget
                      );
                      const reminderKey = targetYmd
                        ? buildReminderKey(selectedBatchMeta.id, phase, item.id, targetYmd)
                        : null;
                      const dueDt =
                        phase === 'during' && item.dueOffsetDays === 24 && selectedJourney.endDate && !item.targetDate
                          ? parseLocalBatchEndDate(selectedJourney.endDate)
                          : ymdToLocalDate(targetYmd);
                      const isUrgent =
                        phase === 'pre' &&
                        !item.completed &&
                        Boolean(dueDt) &&
                        nowMs >= (dueDt as Date).getTime() &&
                        selectedTimer.status !== 'started' &&
                        selectedTimer.status !== 'no_date';
                      return {
                        key: `${phase}:${item.id}`,
                        phase,
                        stepNumber: index + 1,
                        item,
                        dueDate: dueDt,
                        targetYmd,
                        reminderYmd,
                        reminderKey,
                        isUrgent,
                      };
                    });
                  })()}
                  savingKey={savingChecklistKey}
                  allowedViews={allowedViews}
                  mentoringSetupSummary={
                    selectedJourney.mentoringSetup?.groups?.length
                      ? selectedJourney.mentoringSetup.groups
                          .map((g) => `${g.name} (${g.size})`)
                          .join(', ')
                      : undefined
                  }
                  reminderRecipient={reminderConfig.recipientEmail}
                  reminderDaysBefore={reminderConfig.daysBeforeTarget}
                  remindersEnabled={reminderConfig.enabled}
                  sentReminderKeys={sentReminderKeys}
                  sendingReminderKey={sendingReminderKey}
                  onToggleItem={handleToggleChecklistItem}
                  onSaveNote={saveItemNoteDirect}
                  onSaveTargetDate={handleSaveItemTargetDate}
                  onSendItemReminder={handleSendItemReminder}
                  onDeleteItem={handleDeleteChecklistItem}
                  onAddCustomStep={addCustomChecklistItemDirect}
                  onOpenDispatch={openDispatchModal}
                  onOpenMentoringSetup={() => setShowMentoringSetupModal(true)}
                  onOpenMentoringAttendance={() => setShowMentoringAttendanceModal(true)}
                  onNavigate={onNavigate}
                  mentoringFormUrl={MENTORING_GOOGLE_FORM_URL}
                />
              ) : (
                /* Horizontal Journey Map Lanes: Pre-Engagement -> During Training -> Post-Engagement -> Mentoring */
                <div className="space-y-5">
                {(['pre', 'during', 'post', 'mentoring'] as JourneyPhase[]).map((phase) => {
                  const allPhaseItems =
                    phase === 'pre'
                      ? selectedJourney.preChecklist
                      : phase === 'during'
                      ? selectedJourney.duringChecklist
                      : phase === 'post'
                      ? selectedJourney.postChecklist
                      : selectedJourney.mentoringChecklist;
                  const completedCount = allPhaseItems.filter((i) => i.completed).length;
                  const pct = allPhaseItems.length > 0 ? Math.round((completedCount / allPhaseItems.length) * 100) : 0;
                  const isPre = phase === 'pre';
                  const isDuring = phase === 'during';
                  const isPost = phase === 'post';
                  const isMentoring = phase === 'mentoring';
                  const items =
                    isMentoring && mentoringStageFilter !== 'all'
                      ? allPhaseItems.filter(
                          (item) => (item.stageGroup || 'setup') === mentoringStageFilter
                        )
                      : allPhaseItems;
                  const phaseInputValue = isPre
                    ? newPreTitle
                    : isDuring
                    ? newDuringTitle
                    : isPost
                    ? newPostTitle
                    : newMentoringTitle;

                  return (
                    <React.Fragment key={phase}>
                      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-5">
                        {/* Swimlane Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                                  isPre
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : isDuring
                                    ? 'bg-teal-50 text-teal-700 border-teal-200'
                                    : isPost
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                }`}
                              >
                                {isPre
                                  ? 'Phase 1 · Before Launch'
                                  : isDuring
                                  ? 'Phase 2 · During Batch'
                                  : isPost
                                  ? 'Phase 3 · After Launch'
                                  : 'Phase 4 · Mentoring, Evaluation & ACC Support'}
                              </span>
                              <span className="text-xs font-bold text-slate-500">
                                {completedCount} of {allPhaseItems.length} milestones done ({pct}%)
                              </span>
                            </div>
                            <h4 className="text-lg font-bold text-slate-900">
                              {isPre
                                ? 'Pre-Engagement Journey Map'
                                : isDuring
                                ? 'During Training Journey Map'
                                : isPost
                                ? 'Post-Engagement Journey Map'
                                : 'Mentoring & Credential Development Journey Map'}
                            </h4>
                          </div>

                          {/* Compact Add Step Inline */}
                          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                            {isMentoring && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setShowMentoringSetupModal(true)}
                                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-2xs"
                                >
                                  <Users className="w-3.5 h-3.5" />
                                  {selectedJourney.mentoringSetup?.groups?.length
                                    ? `Edit Pairs (${selectedJourney.mentoringSetup.groups.length} Grp)`
                                    : 'Setup Groups & Pairs'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShowMentoringAttendanceModal(true)}
                                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-2xs"
                                >
                                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-300" />
                                  Attendance
                                </button>
                              </>
                            )}
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                handleAddChecklistItem(phase);
                              }}
                              className="flex items-center gap-2 flex-1 sm:flex-initial"
                            >
                              <input
                                type="text"
                                value={phaseInputValue}
                                onChange={(e) => {
                                  if (isPre) setNewPreTitle(e.target.value);
                                  else if (isDuring) setNewDuringTitle(e.target.value);
                                  else if (isPost) setNewPostTitle(e.target.value);
                                  else setNewMentoringTitle(e.target.value);
                                }}
                                placeholder={
                                  isPre
                                    ? 'Add pre-engagement step...'
                                    : isDuring
                                    ? 'Add during-training step...'
                                    : isPost
                                    ? 'Add post-engagement step...'
                                    : 'Add mentoring step...'
                                }
                                className="flex-1 sm:w-52 px-3 py-1.5 text-xs rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                              />
                              <button
                                type="submit"
                                disabled={
                                  savingChecklistKey === `${phase}:add` || !phaseInputValue.trim()
                                }
                                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Add
                              </button>
                            </form>
                          </div>
                        </div>

                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              isPre
                                ? 'bg-blue-600'
                                : isDuring
                                ? 'bg-teal-600'
                                : isPost
                                ? 'bg-emerald-600'
                                : 'bg-indigo-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        {isMentoring && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {([
                              { id: 'all', label: `All (${allPhaseItems.length})` },
                              { id: 'setup', label: 'Setup & Check-in (Day 30–45)' },
                              { id: 'sessions', label: 'Mentoring & Practice (Day 46–95)' },
                              { id: 'evaluation', label: 'Recording & Feedback (Day 85–90)' },
                              { id: 'credentials', label: 'Certificate & Credential Support (Day 95–120+)' },
                            ] as const).map((pill) => (
                              <button
                                key={pill.id}
                                type="button"
                                onClick={() => setMentoringStageFilter(pill.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                  mentoringStageFilter === pill.id
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {pill.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Horizontal Scrollable Connected Journey Track */}
                        <div className="overflow-x-auto pb-3 custom-scrollbar">
                          <div className="flex items-stretch min-w-max pt-1">
                            {items.map((item, idx) => {
                              const targetYmd = resolveItemTargetYmd(
                                phase,
                                item,
                                selectedJourney.startDate,
                                selectedJourney.endDate
                              );
                              const reminderYmd = resolveItemReminderYmd(
                                targetYmd,
                                reminderConfig.daysBeforeTarget
                              );
                              const remKey = targetYmd
                                ? buildReminderKey(selectedBatchMeta.id, phase, item.id, targetYmd)
                                : null;
                              const sentRem = remKey ? sentReminderKeys[remKey] : undefined;
                              const dueDt =
                                isDuring && item.dueOffsetDays === 24 && selectedJourney.endDate && !item.targetDate
                                  ? parseLocalBatchEndDate(selectedJourney.endDate)
                                  : ymdToLocalDate(targetYmd);
                              const isBusy = savingChecklistKey === `${phase}:${item.id}`;
                              const noteKey = `${phase}:${item.id}`;
                              const isEditingNote = editingNoteKey === noteKey;
                              const isEditingCardTarget = editingCardTargetKey === noteKey;
                              const isMilestoneDue =
                                isPre &&
                                !item.completed &&
                                Boolean(dueDt) &&
                                nowMs >= (dueDt as Date).getTime() &&
                                selectedTimer.status !== 'started' &&
                                selectedTimer.status !== 'no_date';
                              const isUrgentWeekItem =
                                isMilestoneDue ||
                                (item.dueOffsetDays === -7 &&
                                  !item.completed &&
                                  selectedTimer.status === 'action_window');
                              const isLast = idx === items.length - 1;

                              return (
                                <div
                                  key={item.id}
                                  className="w-[270px] sm:w-[285px] shrink-0 flex flex-col"
                                >
                                  {/* Horizontal Connector Node Row */}
                                  <div className="flex items-center gap-2 mb-3">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleToggleChecklistItem(phase, item.id)}
                                      className={`w-8 h-8 rounded-full border-2 flex items-center justify-center shrink-0 text-xs font-bold transition-all cursor-pointer ${
                                        item.completed
                                          ? isPre
                                            ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                                            : isDuring
                                            ? 'bg-teal-600 border-teal-600 text-white shadow-xs'
                                            : isPost
                                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                            : 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                                          : isUrgentWeekItem
                                          ? 'bg-amber-100 border-amber-500 text-amber-800 ring-4 ring-amber-200/60'
                                          : 'bg-white border-slate-300 text-slate-600 hover:border-blue-500 hover:text-blue-600'
                                      }`}
                                      aria-label={`Toggle ${item.title}`}
                                      title={item.completed ? 'Mark incomplete' : 'Mark complete'}
                                    >
                                      {isBusy ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : item.completed ? (
                                        <Check className="w-4 h-4" />
                                      ) : (
                                        <span>{idx + 1}</span>
                                      )}
                                    </button>

                                    <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                                      {item.dayReference ? (
                                        <span
                                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                            isUrgentWeekItem
                                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                                              : isPre
                                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80'
                                              : isDuring
                                              ? 'bg-teal-50 text-teal-700 border-teal-200/80'
                                              : isPost
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                              : 'bg-indigo-50 text-indigo-700 border-indigo-200/80'
                                          }`}
                                        >
                                          {item.dayReference}
                                        </span>
                                      ) : item.dueOffsetDays !== undefined ? (
                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                          {item.dueOffsetDays > 0 ? `Day +${item.dueOffsetDays}` : `Day ${item.dueOffsetDays}`}
                                        </span>
                                      ) : (
                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600">
                                          Step {idx + 1}
                                        </span>
                                      )}
                                    </div>

                                    {/* Connecting Track Line to Next Node */}
                                    <div
                                      className={`flex-1 h-0.5 rounded-full mr-1 ${
                                        isLast
                                          ? 'bg-transparent'
                                          : item.completed
                                          ? isPre
                                            ? 'bg-blue-400'
                                            : isDuring
                                            ? 'bg-teal-400'
                                            : isPost
                                            ? 'bg-emerald-400'
                                            : 'bg-indigo-400'
                                          : 'bg-slate-200'
                                      }`}
                                    />
                                  </div>

                                  {/* Horizontal Milestone Card */}
                                  <div
                                    className={`mr-4 flex-1 p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                                      item.completed
                                        ? 'bg-slate-50/90 border-slate-200/80'
                                        : isUrgentWeekItem
                                        ? 'bg-amber-50/70 border-amber-300 shadow-xs'
                                        : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                                    }`}
                                  >
                                    <div className="space-y-2">
                                      <div className="flex items-start justify-between gap-2">
                                        <p
                                          className={`text-sm font-semibold leading-snug ${
                                            item.completed ? 'line-through text-slate-400' : 'text-slate-900'
                                          }`}
                                        >
                                          {item.title}
                                        </p>
                                        <div className="flex items-center gap-0.5 shrink-0">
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
                                        <p className="text-xs text-slate-500 leading-relaxed">
                                          {item.description}
                                        </p>
                                      )}
                                    </div>

                                    <div className="space-y-2 pt-2 border-t border-slate-100">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {item.stageLabel && (
                                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                                            {item.stageLabel}
                                          </span>
                                        )}
                                        {item.timingLabel && (
                                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600">
                                            {item.timingLabel}
                                          </span>
                                        )}
                                        {targetYmd ? (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingCardTargetKey(isEditingCardTarget ? null : noteKey);
                                              setCardTargetDraft(item.targetDate || targetYmd);
                                            }}
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                                              isUrgentWeekItem
                                                ? 'bg-amber-200/80 text-amber-900'
                                                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                                            }`}
                                            title="Click to edit milestone target date"
                                          >
                                            <Calendar className="w-3 h-3" />
                                            {formatYmdReadable(targetYmd)}
                                            <Pencil className="w-2.5 h-2.5 opacity-70" />
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingCardTargetKey(isEditingCardTarget ? null : noteKey);
                                              setCardTargetDraft('');
                                            }}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                                          >
                                            <Calendar className="w-3 h-3" />
                                            Set Target
                                          </button>
                                        )}
                                        {reminderYmd && sentRem && (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                            <Mail className="w-3 h-3" />
                                            Reminded
                                          </span>
                                        )}
                                        {reminderYmd && !sentRem && !item.completed && (
                                          <button
                                            type="button"
                                            disabled={sendingReminderKey === noteKey}
                                            onClick={() => handleSendItemReminder(phase, item.id, false)}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold cursor-pointer disabled:opacity-60"
                                            title={`Auto-reminder scheduled on ${formatYmdReadable(reminderYmd)} (-${reminderConfig.daysBeforeTarget}d) to ${reminderConfig.recipientEmail}. Click to send now.`}
                                          >
                                            {sendingReminderKey === noteKey ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              <BellRing className="w-3 h-3" />
                                            )}
                                            Remind {formatYmdReadable(reminderYmd)}
                                          </button>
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
                                        {item.completed && (
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => handleToggleChecklistItem(phase, item.id)}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-60"
                                            title="Unmark / uncheck this step"
                                          >
                                            <RotateCcw className="w-3 h-3" />
                                            Unmark
                                          </button>
                                        )}
                                      </div>

                                      {(() => {
                                        const emailAction = getMilestoneEmailAction(item);
                                        if (
                                          !(
                                            (item.actionType === 'resources' &&
                                              onNavigate &&
                                              (!allowedViews || allowedViews.includes('resources'))) ||
                                            (item.actionType === 'participants_view' &&
                                              onNavigate &&
                                              (!allowedViews || allowedViews.includes('participants'))) ||
                                            Boolean(emailAction) ||
                                            (item.actionType === 'calendar_invites' && !item.completed) ||
                                            item.actionType === 'mentoring_form' ||
                                            item.actionType === 'mentoring_setup'
                                          )
                                        ) {
                                          return null;
                                        }
                                        return (
                                          <div className="flex flex-wrap gap-1.5">
                                            {item.actionType === 'participants_view' &&
                                              onNavigate &&
                                              (!allowedViews || allowedViews.includes('participants')) && (
                                                <button
                                                  type="button"
                                                  onClick={() => onNavigate('participants')}
                                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold border border-slate-200 cursor-pointer"
                                                >
                                                  <Users className="w-3 h-3" />
                                                  Open Participants
                                                </button>
                                              )}
                                            {(item.id === 'mentoring_participant_sheet' ||
                                              item.id === 'mentoring_practice_hours') && (
                                              <button
                                                type="button"
                                                onClick={() => setShowMentoringAttendanceModal(true)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                                              >
                                                <ClipboardCheck className="w-3 h-3 text-emerald-300" />
                                                Attendance
                                              </button>
                                            )}
                                            {emailAction && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openDispatchModal({
                                                    mode: emailAction.mode,
                                                    phase,
                                                    itemId: item.id,
                                                    itemTitle: item.title,
                                                    templateId: emailAction.templateId,
                                                    buttonLabel: emailAction.label,
                                                    modalTitlePrefix: emailAction.modalTitlePrefix,
                                                  })
                                                }
                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                                  emailAction.mode === 'mentoring_email'
                                                    ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                                                    : emailAction.mode === 'resource_email'
                                                    ? 'bg-teal-50 hover:bg-teal-100 text-teal-700 border-teal-200'
                                                    : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                                                }`}
                                              >
                                                <Send className="w-3 h-3" />
                                                {item.completed
                                                  ? `Resend ${emailAction.label.replace(/^Send\s+/i, '')}`
                                                  : emailAction.label}
                                              </button>
                                            )}
                                            {item.actionType === 'mentoring_form' && (
                                              <a
                                                href={MENTORING_GOOGLE_FORM_URL}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold border border-amber-200"
                                              >
                                                <ExternalLink className="w-3 h-3" />
                                                Open Check-in Form
                                              </a>
                                            )}
                                            {item.actionType === 'mentoring_setup' && (
                                              <button
                                                type="button"
                                                onClick={() => setShowMentoringSetupModal(true)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold border border-indigo-200 cursor-pointer"
                                              >
                                                <Users className="w-3 h-3" />
                                                {selectedJourney.mentoringSetup?.groups?.length
                                                  ? `View / Edit Cohort Pairs (${selectedJourney.mentoringSetup.groups.map((g) => `${g.name}: ${g.size}`).join(', ')})`
                                                  : 'Setup Mentoring Cohorts'}
                                              </button>
                                            )}
                                            {item.actionType === 'resources' &&
                                              onNavigate &&
                                              (!allowedViews || allowedViews.includes('resources')) && (
                                                <button
                                                  type="button"
                                                  onClick={() => onNavigate('resources')}
                                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 text-[11px] font-bold border border-teal-200 cursor-pointer"
                                                >
                                                  <ExternalLink className="w-3 h-3" />
                                                  Open Resources
                                                </button>
                                              )}
                                            {item.actionType === 'calendar_invites' && !item.completed && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openDispatchModal({
                                                    mode: 'calendar_invites',
                                                    phase,
                                                    itemId: item.id,
                                                    itemTitle: item.title,
                                                  })
                                                }
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold border border-emerald-200 cursor-pointer"
                                              >
                                                <CalendarPlus className="w-3 h-3" />
                                                Send Calendar Invites
                                              </button>
                                            )}
                                          </div>
                                        );
                                      })()}

                                      {isEditingCardTarget && (
                                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                          <input
                                            type="date"
                                            value={cardTargetDraft}
                                            onChange={(e) => setCardTargetDraft(e.target.value)}
                                            className="px-2 py-1 text-[11px] rounded-lg border border-blue-300 bg-white"
                                          />
                                          <button
                                            type="button"
                                            disabled={!cardTargetDraft || isBusy}
                                            onClick={async () => {
                                              await handleSaveItemTargetDate(phase, item.id, cardTargetDraft);
                                              setEditingCardTargetKey(null);
                                            }}
                                            className="px-2 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold cursor-pointer"
                                          >
                                            Save
                                          </button>
                                          {item.targetDate && (
                                            <button
                                              type="button"
                                              onClick={async () => {
                                                await handleSaveItemTargetDate(phase, item.id, '');
                                                setEditingCardTargetKey(null);
                                              }}
                                              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
                                            >
                                              Auto
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => setEditingCardTargetKey(null)}
                                            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </div>
                                      )}

                                      {item.notes && !isEditingNote && (
                                        <div className="px-2.5 py-1.5 rounded-lg bg-slate-100/80 border border-slate-200 text-xs text-slate-700 break-words">
                                          {item.notes}
                                        </div>
                                      )}

                                      {isEditingNote && (
                                        <div className="flex items-center gap-1.5">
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
                                            placeholder="Record note..."
                                            className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-white border border-blue-400 rounded-lg focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => handleSaveItemNote(phase, item.id)}
                                            className="p-1.5 bg-blue-600 text-white rounded-lg cursor-pointer"
                                            title="Save Note"
                                          >
                                            <Check className="w-3 h-3" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingNoteKey(null)}
                                            className="p-1.5 bg-white border border-slate-200 text-slate-600 rounded-lg cursor-pointer"
                                            title="Cancel"
                                          >
                                            <X className="w-3 h-3" />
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
                      </div>

                      {isPre && (
                        <div className="flex items-center gap-3 px-2">
                          <div className="flex-1 h-px bg-slate-200" />
                          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-bold tracking-wide shadow-2xs">
                            <Calendar className="w-3 h-3 text-blue-300" />
                            Day 1 · Batch Launch
                            {selectedJourney.startDate ? ` (${formatShortDate(selectedTimer.startDate)})` : ''}
                            {selectedJourney.endDate ? ` → Ends ${formatShortDate(selectedTimer.endDate)}` : ''}
                          </span>
                          <div className="flex-1 h-px bg-slate-200" />
                        </div>
                      )}
                      {isPost && (
                        <div className="flex items-center gap-3 px-2">
                          <div className="flex-1 h-px bg-indigo-200" />
                          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-indigo-900 text-white text-[11px] font-bold tracking-wide shadow-2xs">
                            <Users className="w-3 h-3 text-indigo-300" />
                            Day +30 Post-End · Mentoring Phase
                            {selectedTimer.mentoringStartDate
                              ? ` (Starts ${formatShortDate(selectedTimer.mentoringStartDate)})`
                              : ''}
                          </span>
                          <div className="flex-1 h-px bg-indigo-200" />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
                </div>
              )}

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
                Choose a batch above or click Add Batch to begin recording its Pre- &amp; Post-Engagement Journey.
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
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  End Date (optional · anchors post-engagement milestones)
                </label>
                <input
                  type="date"
                  value={newBatchEndDate}
                  min={newBatchStartDate || undefined}
                  onChange={(e) => setNewBatchEndDate(e.target.value)}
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

      {/* Batch Dispatch Modal (Welcome Email / Calendar Invites / Mentoring Communication) */}
      {dispatchMode && selectedBatchMeta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl p-6 space-y-5 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {dispatchMode === 'welcome_email' ? (
                  <Mail className="w-5 h-5 text-blue-600" />
                ) : dispatchMode === 'mentoring_email' ? (
                  <Mail className="w-5 h-5 text-indigo-600" />
                ) : dispatchMode === 'resource_email' ? (
                  <Mail className="w-5 h-5 text-teal-600" />
                ) : (
                  <CalendarPlus className="w-5 h-5 text-emerald-600" />
                )}
                <h3 className="text-lg font-bold text-slate-900">
                  {dispatchMode === 'welcome_email'
                    ? `Send Welcome Emails — ${selectedBatchMeta.name}`
                    : dispatchMode === 'mentoring_email'
                    ? `Send Mentoring Communication — ${selectedBatchMeta.name}`
                    : dispatchMode === 'resource_email'
                    ? `${dispatchTarget?.modalTitlePrefix || `Send ${dispatchTarget?.itemTitle || 'Email'}`} — ${selectedBatchMeta.name}`
                    : `Send Calendar Invites — ${selectedBatchMeta.name}`}
                </h3>
              </div>
              <button
                type="button"
                disabled={isDispatching}
                onClick={() => setDispatchTarget(null)}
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
                  {dispatchMode === 'mentoring_email'
                    ? 'Once dispatched, "Mentoring Communication (Welcome Email)" will automatically be marked complete.'
                    : dispatchMode === 'resource_email'
                    ? `Once dispatched, "${dispatchTarget?.itemTitle || 'this milestone'}" will automatically be marked complete with your delivery log.`
                    : 'Once dispatched, the corresponding Pre-Engagement checklist item will automatically be marked complete with your user log.'}
                </p>
              </div>

              {dispatchMode === 'welcome_email' ||
              dispatchMode === 'mentoring_email' ||
              dispatchMode === 'resource_email' ? (
                <div className="space-y-3">
                  {/* Template Selector Dropdown from Resource Center */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-bold text-slate-800">
                        Email Template (from Resource Center)
                      </label>
                      {onNavigate && (!allowedViews || allowedViews.includes('resources')) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDispatchTarget(null);
                            onNavigate('resources');
                          }}
                          className="text-[11px] font-bold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          Edit / Create in Resources <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <select
                      value={selectedEmailTemplateId}
                      onChange={(e) => handleSelectDispatchTemplate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <optgroup label="Journey Executive Templates (Advanced HTML)">
                        {resourceTemplates
                          .filter((t) => t.category === 'journey')
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}{t.isCustom ? ' (Custom)' : ''}
                            </option>
                          ))}
                      </optgroup>
                      <optgroup label="Resource Center Templates">
                        {resourceTemplates
                          .filter((t) => t.category !== 'journey')
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}{t.isCustom ? ' (Custom)' : ''}
                            </option>
                          ))}
                      </optgroup>
                      {dispatchMode === 'welcome_email' && (
                        <optgroup label="Built-in Fallback">
                          <option value="__legacy_welcome__">
                            Built-in Calendar Links Welcome Email (Server Default)
                          </option>
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">CC Email (Optional)</label>
                      <input
                        type="email"
                        value={mentoringCc}
                        onChange={(e) => setMentoringCc(e.target.value)}
                        placeholder={dispatchMode === 'mentoring_email' ? 'savneet.kaur@xmonks.com' : 'Optional CC email'}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                  </div>

                  {selectedEmailTemplateId !== '__legacy_welcome__' && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Email Subject</label>
                        <input
                          type="text"
                          value={mentoringSubject}
                          onChange={(e) => setMentoringSubject(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium"
                        />
                      </div>

                      <div className="p-3 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-indigo-950">
                            Attachments {dispatchMode === 'mentoring_email' ? '(Schedule & Oral Assessment Requirements Doc)' : '(Optional Files)'}
                          </span>
                          <label className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-100 text-[11px] font-bold text-indigo-700 cursor-pointer">
                            + Attach Files
                            <input
                              type="file"
                              multiple
                              onChange={handleMentoringFilesSelect}
                              className="hidden"
                            />
                          </label>
                        </div>
                        {mentoringAttachments.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {mentoringAttachments.map((att, idx) => (
                              <span
                                key={`${att.filename}-${idx}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-medium text-slate-700"
                              >
                                {att.filename}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMentoringAttachments((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-indigo-700/80">
                            Optional: attach PDF schedules, welcome guides, or requirement documents.
                          </p>
                        )}
                      </div>

                      {selectedDispatchTemplate && (
                        <details open className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                          <summary className="px-3.5 py-2.5 text-xs font-bold text-slate-700 bg-slate-50 cursor-pointer select-none flex items-center justify-between">
                            <span>Live Template Preview: {selectedDispatchTemplate.name}</span>
                          </summary>
                          <div className="p-2 bg-slate-100">
                            {isFullHtmlTemplate(selectedDispatchTemplate.content) ? (
                              <iframe
                                title="Journey Email Template Preview"
                                srcDoc={buildResourceTemplateHtml(
                                  selectedBatchParticipants[0]?.firstName || 'Participant',
                                  selectedDispatchTemplate,
                                  buildBatchEmailVars(
                                    selectedBatchParticipants[0]?.firstName || 'Participant',
                                    `${selectedBatchParticipants[0]?.firstName || 'Participant'} ${selectedBatchParticipants[0]?.lastName || ''}`.trim()
                                  ),
                                  [],
                                  calendarLinks
                                )}
                                className="w-full h-72 rounded-xl border border-slate-200 bg-white"
                              />
                            ) : (
                              <div
                                className="p-3 bg-white rounded-xl max-h-72 overflow-y-auto"
                                dangerouslySetInnerHTML={{
                                  __html: buildResourceTemplateHtml(
                                    selectedBatchParticipants[0]?.firstName || 'Participant',
                                    selectedDispatchTemplate,
                                    buildBatchEmailVars(
                                      selectedBatchParticipants[0]?.firstName || 'Participant',
                                      `${selectedBatchParticipants[0]?.firstName || 'Participant'} ${selectedBatchParticipants[0]?.lastName || ''}`.trim()
                                    ),
                                    [],
                                    calendarLinks
                                  ),
                                }}
                              />
                            )}
                          </div>
                        </details>
                      )}
                    </>
                  )}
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
                onClick={() => setDispatchTarget(null)}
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
                    : dispatchMode === 'mentoring_email'
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : dispatchMode === 'resource_email'
                    ? 'bg-teal-600 hover:bg-teal-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isDispatching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : dispatchMode === 'welcome_email' ||
                  dispatchMode === 'mentoring_email' ||
                  dispatchMode === 'resource_email' ? (
                  <Send className="w-3.5 h-3.5" />
                ) : (
                  <CalendarPlus className="w-3.5 h-3.5" />
                )}
                {dispatchMode === 'welcome_email'
                  ? 'Send Welcome Emails Now'
                  : dispatchMode === 'mentoring_email'
                  ? 'Send Mentoring Communication Now'
                  : dispatchMode === 'resource_email'
                  ? `${dispatchTarget?.buttonLabel || 'Send Emails'} Now`
                  : 'Send Calendar Invites Now'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Mentoring Cohort Setup Modal */}
      {showMentoringSetupModal && selectedBatchMeta && selectedJourney && (
        <MentoringSetupModal
          batchName={selectedBatchMeta.name}
          mentoringStartDate={
            selectedTimer?.mentoringStartDate
              ? `${selectedTimer.mentoringStartDate.getFullYear()}-${String(selectedTimer.mentoringStartDate.getMonth() + 1).padStart(2, '0')}-${String(selectedTimer.mentoringStartDate.getDate()).padStart(2, '0')}`
              : undefined
          }
          participants={selectedBatchParticipants}
          allParticipants={participants}
          initialSetup={selectedJourney.mentoringSetup}
          isSaving={savingMentoringSetup}
          onClose={() => setShowMentoringSetupModal(false)}
          onSave={handleSaveMentoringSetup}
        />
      )}

      {/* Mentoring Attendance Modal */}
      {showMentoringAttendanceModal && selectedBatchMeta && selectedJourney && (
        <MentoringAttendanceModal
          batchName={selectedBatchMeta.name}
          mentoringStartDate={
            selectedTimer?.mentoringStartDate
              ? `${selectedTimer.mentoringStartDate.getFullYear()}-${String(selectedTimer.mentoringStartDate.getMonth() + 1).padStart(2, '0')}-${String(selectedTimer.mentoringStartDate.getDate()).padStart(2, '0')}`
              : undefined
          }
          participants={selectedBatchParticipants}
          mentoringSetup={selectedJourney.mentoringSetup}
          isSaving={savingMentoringAttendance}
          onClose={() => setShowMentoringAttendanceModal(false)}
          onOpenCohortSetup={() => {
            setShowMentoringAttendanceModal(false);
            setShowMentoringSetupModal(true);
          }}
          onSave={handleSaveMentoringAttendance}
        />
      )}

      {/* Automated Email Reminders Manager Modal */}
      {showRemindersModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold uppercase tracking-wider text-amber-800 mb-1">
                  <BellRing className="w-3 h-3" />
                  Automated Checklist Email Reminders
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  Target Date Email Reminder Schedule (-{reminderConfig.daysBeforeTarget} Days Before Target)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRemindersModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <form
                onSubmit={handleSaveReminderConfig}
                className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Reminder Configuration</h4>
                    <p className="text-xs text-slate-500">
                      Automatically emails incomplete checklist reminders before each item&apos;s Target Date across all batches &amp; phases.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={reminderEnabledDraft}
                      onChange={(e) => setReminderEnabledDraft(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    Auto-Reminders Active
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Recipient Email
                    </label>
                    <input
                      type="email"
                      required
                      value={reminderRecipientDraft}
                      onChange={(e) => setReminderRecipientDraft(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      CC Email (Optional)
                    </label>
                    <input
                      type="email"
                      value={reminderCcDraft}
                      onChange={(e) => setReminderCcDraft(e.target.value)}
                      placeholder="Optional CC..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Days Before Target Date
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={reminderDaysDraft}
                      onChange={(e) =>
                        setReminderDaysDraft(Math.max(0, Math.min(30, Number(e.target.value) || 0)))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
                  <div className="text-[11px] text-slate-500">
                    {reminderLastRunSummary ? (
                      <span>
                        <strong>Last Check:</strong> {reminderLastRunSummary}
                        {reminderLastRunAt ? ` (${new Date(reminderLastRunAt).toLocaleString()})` : ''}
                      </span>
                    ) : (
                      <span>Scheduler checks automatically every 15 minutes.</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={runningReminderSweep}
                      onClick={handleRunRemindersNow}
                      className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {runningReminderSweep ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Run Check &amp; Send Due Now
                    </button>
                    <button
                      type="submit"
                      disabled={savingReminderConfig}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {savingReminderConfig ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      Save Settings
                    </button>
                  </div>
                </div>
              </form>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900">
                    Upcoming &amp; Active Checklist Reminders ({allBatchesReminderQueue.length})
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Example: Target 14 Jan 2027 &rarr; Emails {reminderConfig.recipientEmail} on 12 Jan 2027
                  </span>
                </div>

                {allBatchesReminderQueue.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500">
                    No upcoming checklist items with Target Dates yet. Set batch dates or custom milestone target dates.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="max-h-72 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 sticky top-0">
                          <tr>
                            <th className="px-3.5 py-2.5">Batch / Phase</th>
                            <th className="px-3.5 py-2.5">Checklist Item</th>
                            <th className="px-3.5 py-2.5">Target Date</th>
                            <th className="px-3.5 py-2.5">Reminder (-{reminderConfig.daysBeforeTarget}d)</th>
                            <th className="px-3.5 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {allBatchesReminderQueue.slice(0, 80).map((entry) => (
                            <tr key={entry.key} className="hover:bg-slate-50/70">
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <div className="font-bold text-slate-900">{entry.batchName}</div>
                                <div className="text-[10px] text-slate-500">{getPhaseLabel(entry.phase)}</div>
                              </td>
                              <td className="px-3.5 py-2.5">
                                <div className="font-semibold text-slate-800">{entry.item.title}</div>
                                {entry.item.dayReference && (
                                  <div className="text-[10px] text-slate-500">{entry.item.dayReference}</div>
                                )}
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap font-semibold text-slate-700">
                                {formatYmdReadable(entry.targetDate)}
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap font-bold text-blue-700">
                                {formatYmdReadable(entry.reminderDate)}
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                {entry.status === 'completed' ? (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                                    Completed (Skipped)
                                  </span>
                                ) : entry.status === 'sent' ? (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                    Sent {entry.sentAt ? new Date(entry.sentAt).toLocaleDateString() : ''}
                                  </span>
                                ) : entry.status === 'due_now' ? (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                                    Due Now
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                                    Scheduled
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {recentReminderLogs.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    Recent Dispatched Reminders ({recentReminderLogs.length})
                  </h4>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {recentReminderLogs.slice(0, 15).map((log, i) => (
                      <div
                        key={`${log.key}_${i}`}
                        className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-bold text-slate-900">{log.batchName}</span> ·{' '}
                          <span className="font-medium text-slate-700">{log.itemTitle}</span>{' '}
                          <span className="text-slate-500">
                            (Target {formatYmdReadable(log.targetDate)})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          &rarr; <strong>{log.recipient}</strong> ·{' '}
                          {new Date(log.sentAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}

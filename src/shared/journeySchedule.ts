export type JourneyPhase = 'pre' | 'during' | 'post' | 'mentoring';

export type MentoringStageGroup = 'setup' | 'sessions' | 'evaluation' | 'credentials';

export interface JourneyChecklistItem {
  id: string;
  title: string;
  description?: string;
  phase: JourneyPhase;
  dueOffsetDays?: number;
  targetDate?: string; // Explicit YYYY-MM-DD target date override
  dayReference?: string;
  timingLabel?: string;
  stageLabel?: string;
  stageGroup?: MentoringStageGroup;
  actionType?:
    | 'welcome_email'
    | 'calendar_invites'
    | 'resources'
    | 'mentoring_email'
    | 'mentoring_form'
    | 'mentoring_setup'
    | 'participants_view'
    | 'resource_email';
  defaultTemplateId?: string;
  sendButtonLabel?: string;
  completed: boolean;
  completedAt?: string;
  completedBy?: string;
  notes?: string;
  isDefault?: boolean;
}

export interface BatchJourneyRecord<TSetup = any> {
  batchId: string;
  batchName: string;
  startDate?: string;
  endDate?: string;
  preChecklist: JourneyChecklistItem[];
  duringChecklist: JourneyChecklistItem[];
  postChecklist: JourneyChecklistItem[];
  mentoringChecklist: JourneyChecklistItem[];
  mentoringSetup?: TSetup;
  postTemplateVersion?: number;
  mentoringTemplateVersion?: number;
  batchNotes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface JourneyReminderConfig {
  enabled: boolean;
  recipientEmail: string;
  ccEmail?: string;
  daysBeforeTarget: number;
  senderId?: string;
}

export interface SentReminderRecord {
  key: string;
  batchId: string;
  batchName: string;
  phase: JourneyPhase;
  itemId: string;
  itemTitle: string;
  targetDate: string;
  reminderDate: string;
  recipient: string;
  sentAt: string;
  triggerType: 'auto' | 'manual' | 'test';
}

export const DEFAULT_REMINDER_RECIPIENT = 'karan.verma@xmonks.com';
export const DEFAULT_REMINDER_DAYS_BEFORE = 2;

export const DEFAULT_REMINDER_CONFIG: JourneyReminderConfig = {
  enabled: true,
  recipientEmail: DEFAULT_REMINDER_RECIPIENT,
  ccEmail: '',
  daysBeforeTarget: DEFAULT_REMINDER_DAYS_BEFORE,
  senderId: 'gaurav',
};

export const POST_TEMPLATE_VERSION = 2;
export const MENTORING_TEMPLATE_VERSION = 3;

export const DEFAULT_BATCH_RECORDS: Array<{ id: string; name: string; startDate: string }> = [
  { id: '66', name: 'Batch 66', startDate: '2026-09-17' },
  { id: '67', name: 'Batch 67', startDate: '2026-09-19' },
  { id: '68', name: 'Batch 68', startDate: '2026-11-26' },
];

export const DEPRECATED_POST_IDS = new Set([
  'recordings_resources',
  'coaching_hours_logged',
  'feedback_nps',
  'cmm_tcc_updates',
  'alumni_followup',
]);

export const DEPRECATED_MENTORING_IDS = new Set([
  'mentoring_session_1',
  'mentoring_session_2',
  'mentoring_session_3',
  'mentoring_session_4',
  'mentoring_session_5',
  'mentoring_session_6',
  'mentoring_session_7',
  'mentoring_session_8',
  'mentoring_oral_assessment',
  'credential_cka_webinar',
]);

export const DEFAULT_PRE_ITEMS: Array<Omit<JourneyChecklistItem, 'completed'>> = [
  {
    id: 'whatsapp_cohort_group',
    title: 'Create WhatsApp Cohort Group',
    description:
      'Create the cohort WhatsApp group, add participants, and share group norms, communication guidelines, and key program information.',
    phase: 'pre',
    dueOffsetDays: -7,
    dayReference: 'Day -7',
    timingLabel: '~1 week before',
    isDefault: true,
  },
  {
    id: 'share_prereads',
    title: 'Share Pre-Read Documents (ICF Code of Ethics & ICF Core Competencies) + Welcome note',
    description:
      'Share essential pre-reads including the ICF Code of Ethics, ICF Core Competencies, Coaching log sheet, and selected articles to help participants familiarize themselves with the coaching framework.',
    phase: 'pre',
    dueOffsetDays: -7,
    dayReference: 'Day -7',
    timingLabel: '~1 week before',
    actionType: 'resources',
    isDefault: true,
  },
  {
    id: 'calendar_invites',
    title: 'Send Calendar Invites for All Sessions',
    description:
      'Send calendar invites for all 16 training sessions (Thursday–Sunday, 6:00–9:30 PM) to ensure participants block the time in advance.',
    phase: 'pre',
    dueOffsetDays: -7,
    dayReference: 'Day -7',
    timingLabel: '~1 week before',
    actionType: 'calendar_invites',
    isDefault: true,
  },
  {
    id: 'welcome_email',
    title: 'Send Welcome Email',
    description:
      'Send a welcome note from the facilitator along with the Zoom link and a high-level overview of the program agenda.',
    phase: 'pre',
    dueOffsetDays: -7,
    dayReference: 'Day -7',
    timingLabel: '~1 week before',
    actionType: 'welcome_email',
    defaultTemplateId: 'journey-batch-welcome',
    sendButtonLabel: 'Send Welcome Email',
    isDefault: true,
  },
  {
    id: 'eci_code_attendance',
    title: 'ECI Code & Attendance',
    description:
      'Generate/confirm ECI Code and prepare class attendance sheet / system tracking for cohort sessions.',
    phase: 'pre',
    dueOffsetDays: -4,
    dayReference: 'Day -4',
    timingLabel: '~4 days before',
    isDefault: true,
  },
  {
    id: 'whatsapp_start_reminder',
    title: 'WhatsApp Reminder for Program Start',
    description:
      'Share a brief reminder message in the cohort WhatsApp group including program start details and the Zoom link for easy access.',
    phase: 'pre',
    dueOffsetDays: -2,
    dayReference: 'Day -2',
    timingLabel: '2 days before',
    isDefault: true,
  },
];

export const DEFAULT_DURING_ITEMS: Array<Omit<JourneyChecklistItem, 'completed'>> = [
  {
    id: 'during_share_podcast',
    title: 'Share Podcast',
    description: 'Committing to your own purpose / article.',
    phase: 'during',
    dueOffsetDays: 2,
    dayReference: 'Day 3',
    stageLabel: 'During Training',
    isDefault: true,
  },
  {
    id: 'during_share_podcast_article',
    title: 'Share Podcast & Article',
    description: 'Share Learning coaching from the original gangster of coaching – xMonks Podcast.',
    phase: 'during',
    dueOffsetDays: 3,
    dayReference: 'Day 4',
    stageLabel: 'During Training',
    isDefault: true,
  },
  {
    id: 'during_metaphor_linkedin_reminder',
    title: 'Coaching Metaphor Assignment',
    description:
      'Reminder message for metaphor assignment requesting to tag LinkedIn profile of Gaurav and Preeti.',
    phase: 'during',
    dueOffsetDays: 11,
    dayReference: 'Day 12',
    stageLabel: 'During Training',
    isDefault: true,
  },
  {
    id: 'during_metaphor_email_preeti',
    title: 'Coaching Metaphor Assignment',
    description:
      'Reminder message for metaphor assignment requesting to email Preeti for compiling the assignment.',
    phase: 'during',
    dueOffsetDays: 17,
    dayReference: 'Day 18',
    stageLabel: 'During Training',
    isDefault: true,
  },
  {
    id: 'during_feedback_survey',
    title: 'Participant Feedback Survey',
    description: 'Feedback form shared to gather participant insights on the program experience.',
    phase: 'during',
    dueOffsetDays: 24,
    dayReference: 'Day 25',
    timingLabel: 'End of session',
    stageLabel: 'During Training',
    actionType: 'resource_email',
    defaultTemplateId: 'feedback',
    sendButtonLabel: 'Send Feedback Form',
    isDefault: true,
  },
  {
    id: 'during_feedback_group_message',
    title: 'Feedback Group Reminder & Management Update',
    description:
      'Message to the group that we have shared the feedback asking them to share the feedback and share it with management on Thursday.',
    phase: 'during',
    dueOffsetDays: 24,
    dayReference: 'Day 25',
    timingLabel: 'End of session',
    stageLabel: 'During Training',
    isDefault: true,
  },
  {
    id: 'during_metaphor_diaries',
    title: 'Metaphor Diaries',
    description: 'Email Metaphor Diaries.',
    phase: 'during',
    dueOffsetDays: 24,
    dayReference: 'Day 25',
    timingLabel: 'End of session',
    stageLabel: 'During Training',
    actionType: 'resource_email',
    defaultTemplateId: 'gratitude-diaries',
    sendButtonLabel: 'Send Metaphor Diaries',
    isDefault: true,
  },
];

export const DEFAULT_POST_ITEMS: Array<Omit<JourneyChecklistItem, 'completed'>> = [
  {
    id: 'post_thank_you_note',
    title: 'Thank-You Note',
    description: 'Thank-you email summarizing key takeaways and next steps.',
    phase: 'post',
    dueOffsetDays: 1,
    dayReference: 'Day 26',
    timingLabel: '1 day after training',
    stageLabel: 'Post-Engagement',
    actionType: 'resource_email',
    defaultTemplateId: 'journey-thank-you-wrapup',
    sendButtonLabel: 'Send Thank-You Email',
    isDefault: true,
  },
  {
    id: 'post_dispatch_material',
    title: 'Dispatch Participant Material',
    description: 'Dispatch participant manuals and program materials (if applicable).',
    phase: 'post',
    dueOffsetDays: 2,
    dayReference: 'Day 27–30',
    timingLabel: 'Within 4 days',
    stageLabel: 'Post-Engagement',
    isDefault: true,
  },
];

export const DEFAULT_MENTORING_ITEMS: Array<Omit<JourneyChecklistItem, 'completed'>> = [
  {
    id: 'mentoring_welcome_email',
    title: 'Mentoring Communication',
    description:
      'Send Mentoring Journey welcome email (schedule, Oral Assessment Requirements doc, mandatory Google Form 3 days prior, Zoom ID: 319 114 1277 / Passcode: 9HW1GW).',
    phase: 'mentoring',
    dueOffsetDays: 30,
    dayReference: 'Day 30',
    timingLabel: '~3 weeks after training',
    stageLabel: 'Mentoring & Credential Development Journey',
    stageGroup: 'setup',
    actionType: 'mentoring_email',
    defaultTemplateId: 'journey-mentoring-comm',
    sendButtonLabel: 'Send Mentoring Email',
    isDefault: true,
  },
  {
    id: 'mentoring_checkin_confirmation',
    title: 'Participant Check-in & Batch Confirmation',
    description:
      'Verify mandatory Google Form check-in submissions and finalize confirmed participants joining the mentoring cohort.',
    phase: 'mentoring',
    dueOffsetDays: 35,
    dayReference: 'Day 35–39',
    timingLabel: '~2 weeks before mentoring',
    stageLabel: 'Mentoring & Credential Development Journey',
    stageGroup: 'setup',
    actionType: 'mentoring_form',
    isDefault: true,
  },
  {
    id: 'mentoring_cohort_setup',
    title: 'Mentoring Cohorts Setup',
    description:
      'Split cohort into even mentoring groups (min 10 per group; e.g. 24 → 12+12, 36 → 12×3) with Coach & Coachee columns (1× Coach & 1× Coachee, max 2).',
    phase: 'mentoring',
    dueOffsetDays: 40,
    dayReference: 'Day 40–45',
    timingLabel: 'Before mentoring begins',
    stageLabel: 'Mentoring & Credential Development Journey',
    stageGroup: 'setup',
    actionType: 'mentoring_setup',
    isDefault: true,
  },
  {
    id: 'mentoring_participant_sheet',
    title: 'Participant Sheet Readiness',
    description:
      'Verify participant roster sheet, attendance status, and Coach/Coachee completion logs are up to date.',
    phase: 'mentoring',
    stageLabel: 'Mentoring',
    stageGroup: 'sessions',
    actionType: 'participants_view',
    isDefault: true,
  },
  {
    id: 'mentoring_practice_hours',
    title: 'Coaching Practice Hours',
    description:
      'Track mandatory participant coaching practice hours during the mentoring period (Day 46–95).',
    phase: 'mentoring',
    dueOffsetDays: 46,
    dayReference: 'Day 46–95',
    timingLabel: 'During mentoring period',
    stageLabel: 'Mentoring (Coaching Practice Requirement)',
    stageGroup: 'sessions',
    actionType: 'participants_view',
    isDefault: true,
  },
  {
    id: 'mentoring_recording_submission',
    title: 'Coaching Recording Submission',
    description:
      'Collect 25–40 min unedited coaching audio recording + verbatim transcript before final mentoring session.',
    phase: 'mentoring',
    dueOffsetDays: 85,
    dayReference: 'Day 85–90',
    timingLabel: 'Before final mentoring session',
    stageLabel: 'Mentoring (Coaching Submission)',
    stageGroup: 'evaluation',
    isDefault: true,
  },
  {
    id: 'mentoring_feedback_email',
    title: 'Feedback Email on Mentoring',
    description:
      'Send mentoring feedback survey / wrap-up email to participants after last session of mentoring.',
    phase: 'mentoring',
    timingLabel: 'After last session of mentoring',
    stageGroup: 'evaluation',
    actionType: 'resource_email',
    defaultTemplateId: 'journey-mentoring-feedback',
    sendButtonLabel: 'Send Mentoring Feedback',
    isDefault: true,
  },
  {
    id: 'tasc_certificate_release',
    title: 'Certificate Release',
    description:
      'Issue official Erickson TASC certificate within 30 days upon completion of mentoring hours and evaluation.',
    phase: 'mentoring',
    dueOffsetDays: 120,
    dayReference: 'Day 120',
    timingLabel: 'Within 30 days',
    stageLabel: 'TASC Program Completion',
    stageGroup: 'credentials',
    isDefault: true,
  },
  {
    id: 'credential_cka_material',
    title: 'CKA Study Material',
    description:
      'Share ICF Coach Knowledge Assessment (CKA / credentialing exam) study materials and mock prep guides at end of mentoring.',
    phase: 'mentoring',
    dueOffsetDays: 95,
    dayReference: 'Day 95',
    timingLabel: 'End of mentoring',
    stageLabel: 'Credential Support',
    stageGroup: 'credentials',
    isDefault: true,
  },
  {
    id: 'credential_acc_guidance',
    title: 'ACC Application Guidance',
    description:
      'Provide step-by-step guidance post certification for submitting the ICF ACC credentialing application & coaching log.',
    phase: 'mentoring',
    dueOffsetDays: 120,
    dayReference: 'Day 120+',
    timingLabel: 'Post certification',
    stageLabel: 'Credential Support',
    stageGroup: 'credentials',
    isDefault: true,
  },
  {
    id: 'credential_acc_clinic',
    title: 'ACC Application Support Clinic',
    description:
      'Host live ACC application support clinic post certification to review submissions and resolve ICF filing queries.',
    phase: 'mentoring',
    dueOffsetDays: 120,
    dayReference: 'Day 120+',
    timingLabel: 'Post certification',
    stageLabel: 'Credential Support',
    stageGroup: 'credentials',
    isDefault: true,
  },
  {
    id: 'credential_acc_completion',
    title: 'ACC Completion & Congratulation',
    description:
      'Celebrate ACC credential completion and send congratulations email to certified ICF ACC coaches.',
    phase: 'mentoring',
    dueOffsetDays: 120,
    dayReference: 'Day 120+',
    timingLabel: 'Post credentialing',
    stageLabel: 'ACC Completion',
    stageGroup: 'credentials',
    actionType: 'resource_email',
    defaultTemplateId: 'journey-acc-congratulations',
    sendButtonLabel: 'Send Congratulations',
    isDefault: true,
  },
];

const DEFAULT_DURING_BY_ID = new Map(DEFAULT_DURING_ITEMS.map((item) => [item.id, item]));
const DEFAULT_POST_BY_ID = new Map(DEFAULT_POST_ITEMS.map((item) => [item.id, item]));
const DEFAULT_MENTORING_BY_ID = new Map(DEFAULT_MENTORING_ITEMS.map((item) => [item.id, item]));
const DEFAULT_POST_IDS = new Set(DEFAULT_POST_ITEMS.map((item) => item.id));
const DEFAULT_MENTORING_IDS = new Set(DEFAULT_MENTORING_ITEMS.map((item) => item.id));

export interface MilestoneEmailAction {
  mode: 'welcome_email' | 'mentoring_email' | 'resource_email';
  templateId: string;
  label: string;
  modalTitlePrefix: string;
}

const MILESTONE_EMAIL_ACTION_BY_ID: Record<string, MilestoneEmailAction> = {
  welcome_email: {
    mode: 'welcome_email',
    templateId: 'journey-batch-welcome',
    label: 'Send Welcome Email',
    modalTitlePrefix: 'Send Welcome Emails',
  },
  during_feedback_survey: {
    mode: 'resource_email',
    templateId: 'feedback',
    label: 'Send Feedback Form',
    modalTitlePrefix: 'Send Feedback Form',
  },
  during_metaphor_diaries: {
    mode: 'resource_email',
    templateId: 'gratitude-diaries',
    label: 'Send Metaphor Diaries',
    modalTitlePrefix: 'Send Metaphor Diaries',
  },
  post_thank_you_note: {
    mode: 'resource_email',
    templateId: 'journey-thank-you-wrapup',
    label: 'Send Thank-You Email',
    modalTitlePrefix: 'Send Thank-You Note',
  },
  mentoring_welcome_email: {
    mode: 'mentoring_email',
    templateId: 'journey-mentoring-comm',
    label: 'Send Mentoring Email',
    modalTitlePrefix: 'Send Mentoring Communication',
  },
  mentoring_feedback_email: {
    mode: 'resource_email',
    templateId: 'journey-mentoring-feedback',
    label: 'Send Mentoring Feedback',
    modalTitlePrefix: 'Send Mentoring Feedback Email',
  },
  credential_acc_completion: {
    mode: 'resource_email',
    templateId: 'journey-acc-congratulations',
    label: 'Send Congratulations',
    modalTitlePrefix: 'Send ACC Congratulations Email',
  },
};

export function getMilestoneEmailAction(
  item: Pick<JourneyChecklistItem, 'id' | 'actionType' | 'defaultTemplateId' | 'sendButtonLabel' | 'title'>
): MilestoneEmailAction | null {
  const mapped = MILESTONE_EMAIL_ACTION_BY_ID[item.id];
  if (mapped) return mapped;
  if (item.actionType === 'welcome_email') return MILESTONE_EMAIL_ACTION_BY_ID.welcome_email;
  if (item.actionType === 'mentoring_email') return MILESTONE_EMAIL_ACTION_BY_ID.mentoring_welcome_email;
  if (item.actionType === 'resource_email' && item.defaultTemplateId) {
    return {
      mode: 'resource_email',
      templateId: item.defaultTemplateId,
      label: item.sendButtonLabel || 'Send Email',
      modalTitlePrefix: `Send ${item.title}`,
    };
  }
  return null;
}

function syncItemActionMetadata(
  savedItem: JourneyChecklistItem,
  def?: Omit<JourneyChecklistItem, 'completed'>
): JourneyChecklistItem {
  if (!def) return savedItem;
  const next: JourneyChecklistItem = { ...savedItem };
  if (def.actionType && !next.actionType) next.actionType = def.actionType;
  if (def.defaultTemplateId && !next.defaultTemplateId) next.defaultTemplateId = def.defaultTemplateId;
  if (def.sendButtonLabel && !next.sendButtonLabel) next.sendButtonLabel = def.sendButtonLabel;
  return next;
}

export function buildDefaultChecklist(phase: JourneyPhase): JourneyChecklistItem[] {
  const source =
    phase === 'pre'
      ? DEFAULT_PRE_ITEMS
      : phase === 'during'
      ? DEFAULT_DURING_ITEMS
      : phase === 'post'
      ? DEFAULT_POST_ITEMS
      : DEFAULT_MENTORING_ITEMS;
  return source.map((item) => ({ ...item, completed: false }));
}

export function resolveLegacyLaunchedCompletion(
  savedPre?: JourneyChecklistItem[],
  savedPost?: JourneyChecklistItem[]
): { allDone: boolean; completedAt?: string; completedBy?: string } {
  const preDone = Boolean(savedPre?.length && savedPre.every((i) => i.completed));
  const postDone = Boolean(savedPost?.length && savedPost.every((i) => i.completed));
  if (!preDone || !postDone) return { allDone: false };
  const sample =
    savedPost?.find((i) => i.completedAt || i.completedBy) ||
    savedPre?.find((i) => i.completedAt || i.completedBy);
  return {
    allDone: true,
    ...(sample?.completedAt ? { completedAt: sample.completedAt } : {}),
    ...(sample?.completedBy ? { completedBy: sample.completedBy } : {}),
  };
}

export function reconcileDuringChecklist(
  savedItems?: JourneyChecklistItem[],
  legacyDone?: { allDone: boolean; completedAt?: string; completedBy?: string }
): JourneyChecklistItem[] {
  if (savedItems && savedItems.length > 0) {
    return savedItems.map((item) => syncItemActionMetadata(item, DEFAULT_DURING_BY_ID.get(item.id)));
  }
  return DEFAULT_DURING_ITEMS.map((item) => ({
    ...item,
    completed: Boolean(legacyDone?.allDone),
    ...(legacyDone?.allDone && legacyDone.completedAt ? { completedAt: legacyDone.completedAt } : {}),
    ...(legacyDone?.allDone && legacyDone.completedBy ? { completedBy: legacyDone.completedBy } : {}),
  }));
}

export function reconcilePostChecklist(
  savedItems?: JourneyChecklistItem[],
  savedVersion?: number,
  legacyDone?: { allDone: boolean; completedAt?: string; completedBy?: string }
): JourneyChecklistItem[] {
  if (!savedItems || savedItems.length === 0) {
    return buildDefaultChecklist('post');
  }
  const hasDeprecated = savedItems.some((item) => DEPRECATED_POST_IDS.has(item.id));
  if (savedVersion === POST_TEMPLATE_VERSION && !hasDeprecated) {
    return savedItems.map((item) => syncItemActionMetadata(item, DEFAULT_POST_BY_ID.get(item.id)));
  }

  const savedById = new Map(savedItems.map((item) => [item.id, item]));
  const reconciledDefaults: JourneyChecklistItem[] = DEFAULT_POST_ITEMS.map((def) => {
    const prev = savedById.get(def.id);
    if (prev) {
      return {
        ...def,
        completed: Boolean(prev.completed),
        ...(prev.targetDate ? { targetDate: prev.targetDate } : {}),
        ...(prev.completedAt ? { completedAt: prev.completedAt } : {}),
        ...(prev.completedBy ? { completedBy: prev.completedBy } : {}),
        ...(prev.notes ? { notes: prev.notes } : {}),
      };
    }
    return {
      ...def,
      completed: Boolean(legacyDone?.allDone),
      ...(legacyDone?.allDone && legacyDone.completedAt ? { completedAt: legacyDone.completedAt } : {}),
      ...(legacyDone?.allDone && legacyDone.completedBy ? { completedBy: legacyDone.completedBy } : {}),
    };
  });

  const customItems = savedItems.filter(
    (item) =>
      item.isDefault === false &&
      !DEPRECATED_POST_IDS.has(item.id) &&
      !DEFAULT_POST_IDS.has(item.id)
  );

  return [...reconciledDefaults, ...customItems];
}

export function reconcileMentoringChecklist(
  savedItems?: JourneyChecklistItem[],
  savedVersion?: number
): JourneyChecklistItem[] {
  if (!savedItems || savedItems.length === 0) {
    return buildDefaultChecklist('mentoring');
  }
  const hasDeprecated = savedItems.some((item) => DEPRECATED_MENTORING_IDS.has(item.id));
  if (savedVersion === MENTORING_TEMPLATE_VERSION && !hasDeprecated) {
    return savedItems.map((item) => syncItemActionMetadata(item, DEFAULT_MENTORING_BY_ID.get(item.id)));
  }

  const savedById = new Map(savedItems.map((item) => [item.id, item]));
  const reconciledDefaults: JourneyChecklistItem[] = DEFAULT_MENTORING_ITEMS.map((def) => {
    const prev = savedById.get(def.id);
    return {
      ...def,
      completed: Boolean(prev?.completed),
      ...(prev?.targetDate ? { targetDate: prev.targetDate } : {}),
      ...(prev?.completedAt ? { completedAt: prev.completedAt } : {}),
      ...(prev?.completedBy ? { completedBy: prev.completedBy } : {}),
      ...(prev?.notes ? { notes: prev.notes } : {}),
    };
  });

  const customItems = savedItems.filter(
    (item) =>
      item.isDefault === false &&
      !DEPRECATED_MENTORING_IDS.has(item.id) &&
      !DEFAULT_MENTORING_IDS.has(item.id)
  );

  return [...reconciledDefaults, ...customItems];
}

export function resolveBatchJourneyRecord<TSetup = any>(
  batchId: string,
  batchName: string,
  fallbackStartDate?: string,
  fallbackEndDate?: string,
  saved?: Partial<BatchJourneyRecord<TSetup>>
): BatchJourneyRecord<TSetup> {
  const preChecklist = saved?.preChecklist?.length
    ? saved.preChecklist
    : buildDefaultChecklist('pre');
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
    batchId,
    batchName: saved?.batchName || batchName,
    startDate: saved?.startDate || fallbackStartDate || '',
    endDate: saved?.endDate || fallbackEndDate || '',
    preChecklist,
    duringChecklist,
    postChecklist,
    mentoringChecklist,
    ...(saved?.mentoringSetup ? { mentoringSetup: saved.mentoringSetup } : {}),
    postTemplateVersion: POST_TEMPLATE_VERSION,
    mentoringTemplateVersion: MENTORING_TEMPLATE_VERSION,
    batchNotes: saved?.batchNotes || '',
    ...(saved?.updatedAt ? { updatedAt: saved.updatedAt } : {}),
    ...(saved?.updatedBy ? { updatedBy: saved.updatedBy } : {}),
  };
}

export function isValidYmd(dateStr?: string): dateStr is string {
  return Boolean(dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim()));
}

export function addDaysYmd(ymd: string, offsetDays: number): string {
  const [year, month, day] = ymd.trim().split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day + offsetDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ymdToLocalDate(ymd?: string | null): Date | null {
  if (!isValidYmd(ymd || undefined)) return null;
  const [year, month, day] = (ymd as string).trim().split('-').map(Number);
  const dt = new Date(year, month - 1, day, 9, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatYmdReadable(ymd?: string | null): string {
  const dt = ymdToLocalDate(ymd);
  if (!dt) return 'Not set';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getTodayIstYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function getPhaseLabel(phase: JourneyPhase): string {
  return phase === 'pre'
    ? 'Pre-Engagement'
    : phase === 'during'
    ? 'During Training'
    : phase === 'post'
    ? 'Post-Engagement'
    : 'Mentoring & Credentialing';
}

export function resolveItemTargetYmd(
  phase: JourneyPhase,
  item: Pick<JourneyChecklistItem, 'targetDate' | 'dueOffsetDays'>,
  startDate?: string,
  endDate?: string
): string | null {
  if (isValidYmd(item.targetDate)) {
    return item.targetDate.trim();
  }
  if (phase === 'during' && item.dueOffsetDays === 24 && isValidYmd(endDate)) {
    return endDate.trim();
  }
  const anchor =
    phase === 'pre' || phase === 'during'
      ? startDate
      : isValidYmd(endDate)
      ? endDate
      : startDate;
  if (!isValidYmd(anchor) || item.dueOffsetDays === undefined) {
    return null;
  }
  return addDaysYmd(anchor.trim(), item.dueOffsetDays);
}

export function resolveItemReminderYmd(
  targetYmd: string | null,
  daysBeforeTarget: number = DEFAULT_REMINDER_DAYS_BEFORE
): string | null {
  if (!isValidYmd(targetYmd || undefined)) return null;
  return addDaysYmd(targetYmd as string, -Math.max(0, Math.floor(daysBeforeTarget)));
}

export function buildReminderKey(
  batchId: string,
  phase: JourneyPhase,
  itemId: string,
  targetYmd: string
): string {
  return `${batchId}|${phase}|${itemId}|${targetYmd}`;
}

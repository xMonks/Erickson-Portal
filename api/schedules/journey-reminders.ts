import { handleSchedule } from "@vercel/schedules";
import { readFileSync } from "fs";
import path from "path";
import nodemailer from "nodemailer";
import { initializeApp, getApps } from "firebase/app";
import { getFirestore, doc, getDoc, setDoc, runTransaction } from "firebase/firestore";

type JourneyPhase = "pre" | "during" | "post" | "mentoring";

interface JourneyChecklistItem {
  id: string;
  title: string;
  description?: string;
  phase: JourneyPhase;
  dueOffsetDays?: number;
  targetDate?: string;
  dayReference?: string;
  timingLabel?: string;
  stageLabel?: string;
  stageGroup?: "setup" | "sessions" | "evaluation" | "credentials";
  actionType?: string;
  completed: boolean;
  completedAt?: string;
  completedBy?: string;
  notes?: string;
  isDefault?: boolean;
}

interface BatchJourneyRecord {
  batchId: string;
  batchName: string;
  startDate?: string;
  endDate?: string;
  preChecklist: JourneyChecklistItem[];
  duringChecklist: JourneyChecklistItem[];
  postChecklist: JourneyChecklistItem[];
  mentoringChecklist: JourneyChecklistItem[];
  postTemplateVersion?: number;
  mentoringTemplateVersion?: number;
}

interface JourneyReminderConfig {
  enabled: boolean;
  recipientEmail: string;
  ccEmail?: string;
  daysBeforeTarget: number;
  senderId?: string;
}

interface SentReminderRecord {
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
  triggerType: "auto" | "manual" | "test";
}

const DEFAULT_REMINDER_RECIPIENT = "karan.verma@xmonks.com";
const DEFAULT_REMINDER_DAYS_BEFORE = 2;
const DEFAULT_REMINDER_CONFIG: JourneyReminderConfig = {
  enabled: true,
  recipientEmail: DEFAULT_REMINDER_RECIPIENT,
  ccEmail: "",
  daysBeforeTarget: DEFAULT_REMINDER_DAYS_BEFORE,
  senderId: "gaurav",
};
const POST_TEMPLATE_VERSION = 2;
const MENTORING_TEMPLATE_VERSION = 2;
const DEFAULT_BATCH_RECORDS = [
  { id: "66", name: "Batch 66", startDate: "2026-09-17" },
  { id: "67", name: "Batch 67", startDate: "2026-09-19" },
  { id: "68", name: "Batch 68", startDate: "2026-11-26" },
];
const DEPRECATED_POST_IDS = new Set([
  "recordings_resources",
  "coaching_hours_logged",
  "feedback_nps",
  "cmm_tcc_updates",
  "alumni_followup",
]);
const DEPRECATED_MENTORING_IDS = new Set([
  "mentoring_session_1",
  "mentoring_session_2",
  "mentoring_session_3",
  "mentoring_session_4",
  "mentoring_session_5",
  "mentoring_session_6",
  "mentoring_session_7",
  "mentoring_session_8",
  "mentoring_oral_assessment",
  "credential_cka_webinar",
]);

const DEFAULT_PRE_ITEMS: Array<Omit<JourneyChecklistItem, "completed">> = [
  { id: "whatsapp_cohort_group", title: "Create WhatsApp Cohort Group", description: "Create the cohort WhatsApp group, add participants, and share group norms, communication guidelines, and key program information.", phase: "pre", dueOffsetDays: -7, dayReference: "Day -7", timingLabel: "~1 week before", isDefault: true },
  { id: "share_prereads", title: "Share Pre-Read Documents (ICF Code of Ethics & ICF Core Competencies) + Welcome note", description: "Share essential pre-reads including the ICF Code of Ethics, ICF Core Competencies, Coaching log sheet, and selected articles to help participants familiarize themselves with the coaching framework.", phase: "pre", dueOffsetDays: -7, dayReference: "Day -7", timingLabel: "~1 week before", actionType: "resources", isDefault: true },
  { id: "calendar_invites", title: "Send Calendar Invites for All Sessions", description: "Send calendar invites for all 16 training sessions (Thursday–Sunday, 6:00–9:30 PM) to ensure participants block the time in advance.", phase: "pre", dueOffsetDays: -7, dayReference: "Day -7", timingLabel: "~1 week before", actionType: "calendar_invites", isDefault: true },
  { id: "welcome_email", title: "Send Welcome Email", description: "Send a welcome note from the facilitator along with the Zoom link and a high-level overview of the program agenda.", phase: "pre", dueOffsetDays: -7, dayReference: "Day -7", timingLabel: "~1 week before", actionType: "welcome_email", isDefault: true },
  { id: "eci_code_attendance", title: "ECI Code & Attendance", description: "Generate/confirm ECI Code and prepare class attendance sheet / system tracking for cohort sessions.", phase: "pre", dueOffsetDays: -4, dayReference: "Day -4", timingLabel: "~4 days before", isDefault: true },
  { id: "whatsapp_start_reminder", title: "WhatsApp Reminder for Program Start", description: "Share a brief reminder message in the cohort WhatsApp group including program start details and the Zoom link for easy access.", phase: "pre", dueOffsetDays: -2, dayReference: "Day -2", timingLabel: "2 days before", isDefault: true },
];

const DEFAULT_DURING_ITEMS: Array<Omit<JourneyChecklistItem, "completed">> = [
  { id: "during_share_podcast", title: "Share Podcast", description: "Committing to your own purpose / article.", phase: "during", dueOffsetDays: 2, dayReference: "Day 3", stageLabel: "During Training", isDefault: true },
  { id: "during_share_podcast_article", title: "Share Podcast & Article", description: "Share Learning coaching from the original gangster of coaching – xMonks Podcast.", phase: "during", dueOffsetDays: 3, dayReference: "Day 4", stageLabel: "During Training", isDefault: true },
  { id: "during_metaphor_linkedin_reminder", title: "Coaching Metaphor Assignment", description: "Reminder message for metaphor assignment requesting to tag LinkedIn profile of Gaurav and Preeti.", phase: "during", dueOffsetDays: 11, dayReference: "Day 12", stageLabel: "During Training", isDefault: true },
  { id: "during_metaphor_email_preeti", title: "Coaching Metaphor Assignment", description: "Reminder message for metaphor assignment requesting to email Preeti for compiling the assignment.", phase: "during", dueOffsetDays: 17, dayReference: "Day 18", stageLabel: "During Training", isDefault: true },
  { id: "during_feedback_survey", title: "Participant Feedback Survey", description: "Feedback form shared to gather participant insights on the program experience.", phase: "during", dueOffsetDays: 24, dayReference: "Day 25", timingLabel: "End of session", stageLabel: "During Training", isDefault: true },
  { id: "during_feedback_group_message", title: "Feedback Group Reminder & Management Update", description: "Message to the group that we have shared the feedback asking them to share the feedback and share it with management on Thursday.", phase: "during", dueOffsetDays: 24, dayReference: "Day 25", timingLabel: "End of session", stageLabel: "During Training", isDefault: true },
  { id: "during_metaphor_diaries", title: "Metaphor Diaries", description: "Email Metaphor Diaries.", phase: "during", dueOffsetDays: 24, dayReference: "Day 25", timingLabel: "End of session", stageLabel: "During Training", isDefault: true },
];

const DEFAULT_POST_ITEMS: Array<Omit<JourneyChecklistItem, "completed">> = [
  { id: "post_thank_you_note", title: "Thank-You Note", description: "Thank-you email summarizing key takeaways and next steps.", phase: "post", dueOffsetDays: 1, dayReference: "Day 26", timingLabel: "1 day after training", stageLabel: "Post-Engagement", isDefault: true },
  { id: "post_dispatch_material", title: "Dispatch Participant Material", description: "Dispatch participant manuals and program materials (if applicable).", phase: "post", dueOffsetDays: 2, dayReference: "Day 27–30", timingLabel: "Within 4 days", stageLabel: "Post-Engagement", isDefault: true },
];

const DEFAULT_MENTORING_ITEMS: Array<Omit<JourneyChecklistItem, "completed">> = [
  { id: "mentoring_welcome_email", title: "Mentoring Communication", description: "Send Mentoring Journey welcome email (schedule, Oral Assessment Requirements doc, mandatory Google Form 3 days prior, Zoom ID: 319 114 1277 / Passcode: 9HW1GW).", phase: "mentoring", dueOffsetDays: 30, dayReference: "Day 30", timingLabel: "~3 weeks after training", stageLabel: "Mentoring & Credential Development Journey", stageGroup: "setup", actionType: "mentoring_email", isDefault: true },
  { id: "mentoring_checkin_confirmation", title: "Participant Check-in & Batch Confirmation", description: "Verify mandatory Google Form check-in submissions and finalize confirmed participants joining the mentoring cohort.", phase: "mentoring", dueOffsetDays: 35, dayReference: "Day 35–39", timingLabel: "~2 weeks before mentoring", stageLabel: "Mentoring & Credential Development Journey", stageGroup: "setup", actionType: "mentoring_form", isDefault: true },
  { id: "mentoring_cohort_setup", title: "Mentoring Cohorts Setup", description: "Split cohort into even mentoring groups (min 10 per group; e.g. 24 → 12+12, 36 → 12×3) with Coach & Coachee columns (1× Coach & 1× Coachee, max 2).", phase: "mentoring", dueOffsetDays: 40, dayReference: "Day 40–45", timingLabel: "Before mentoring begins", stageLabel: "Mentoring & Credential Development Journey", stageGroup: "setup", actionType: "mentoring_setup", isDefault: true },
  { id: "mentoring_participant_sheet", title: "Participant Sheet Readiness", description: "Verify participant roster sheet, attendance status, and Coach/Coachee completion logs are up to date.", phase: "mentoring", stageLabel: "Mentoring", stageGroup: "sessions", actionType: "participants_view", isDefault: true },
  { id: "mentoring_practice_hours", title: "Coaching Practice Hours", description: "Track mandatory participant coaching practice hours during the mentoring period (Day 46–95).", phase: "mentoring", dueOffsetDays: 46, dayReference: "Day 46–95", timingLabel: "During mentoring period", stageLabel: "Mentoring (Coaching Practice Requirement)", stageGroup: "sessions", actionType: "participants_view", isDefault: true },
  { id: "mentoring_recording_submission", title: "Coaching Recording Submission", description: "Collect 25–40 min unedited coaching audio recording + verbatim transcript before final mentoring session.", phase: "mentoring", dueOffsetDays: 85, dayReference: "Day 85–90", timingLabel: "Before final mentoring session", stageLabel: "Mentoring (Coaching Submission)", stageGroup: "evaluation", isDefault: true },
  { id: "mentoring_feedback_email", title: "Feedback Email on Mentoring", description: "Send mentoring feedback survey / wrap-up email to participants after last session of mentoring.", phase: "mentoring", timingLabel: "After last session of mentoring", stageGroup: "evaluation", isDefault: true },
  { id: "tasc_certificate_release", title: "Certificate Release", description: "Issue official Erickson TASC certificate within 30 days upon completion of mentoring hours and evaluation.", phase: "mentoring", dueOffsetDays: 120, dayReference: "Day 120", timingLabel: "Within 30 days", stageLabel: "TASC Program Completion", stageGroup: "credentials", isDefault: true },
  { id: "credential_cka_material", title: "CKA Study Material", description: "Share ICF Coach Knowledge Assessment (CKA / credentialing exam) study materials and mock prep guides at end of mentoring.", phase: "mentoring", dueOffsetDays: 95, dayReference: "Day 95", timingLabel: "End of mentoring", stageLabel: "Credential Support", stageGroup: "credentials", isDefault: true },
  { id: "credential_acc_guidance", title: "ACC Application Guidance", description: "Provide step-by-step guidance post certification for submitting the ICF ACC credentialing application & coaching log.", phase: "mentoring", dueOffsetDays: 120, dayReference: "Day 120+", timingLabel: "Post certification", stageLabel: "Credential Support", stageGroup: "credentials", isDefault: true },
  { id: "credential_acc_clinic", title: "ACC Application Support Clinic", description: "Host live ACC application support clinic post certification to review submissions and resolve ICF filing queries.", phase: "mentoring", dueOffsetDays: 120, dayReference: "Day 120+", timingLabel: "Post certification", stageLabel: "Credential Support", stageGroup: "credentials", isDefault: true },
];

const DEFAULT_POST_IDS = new Set(DEFAULT_POST_ITEMS.map((i) => i.id));
const DEFAULT_MENTORING_IDS = new Set(DEFAULT_MENTORING_ITEMS.map((i) => i.id));

function getFirestoreDb() {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  const firebaseConfig = JSON.parse(readFileSync(configPath, "utf-8"));
  const existing = getApps().find((a) => a.name === "firebase-schedule-app");
  const fbApp = existing || initializeApp(firebaseConfig, "firebase-schedule-app");
  return getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);
}

function buildDefaultChecklist(phase: JourneyPhase): JourneyChecklistItem[] {
  const source =
    phase === "pre"
      ? DEFAULT_PRE_ITEMS
      : phase === "during"
      ? DEFAULT_DURING_ITEMS
      : phase === "post"
      ? DEFAULT_POST_ITEMS
      : DEFAULT_MENTORING_ITEMS;
  return source.map((item) => ({ ...item, completed: false }));
}

function isValidYmd(str?: string): str is string {
  return Boolean(str && /^\d{4}-\d{2}-\d{2}$/.test(str.trim()));
}

function addDaysYmd(ymd: string, offsetDays: number): string {
  const [y, m, d] = ymd.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function formatYmdReadable(ymd?: string | null): string {
  if (!isValidYmd(ymd || undefined)) return "Not set";
  const [y, m, d] = (ymd as string).trim().split("-").map(Number);
  return new Date(y, m - 1, d, 9, 0, 0, 0).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getTodayIstYmd(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getPhaseLabel(phase: JourneyPhase): string {
  return phase === "pre"
    ? "Pre-Engagement"
    : phase === "during"
    ? "During Training"
    : phase === "post"
    ? "Post-Engagement"
    : "Mentoring & Credentialing";
}

function resolveBatchRecord(
  batchId: string,
  batchName: string,
  fallbackStart: string,
  fallbackEnd: string,
  saved?: Partial<BatchJourneyRecord>
): BatchJourneyRecord {
  const preChecklist = saved?.preChecklist?.length ? saved.preChecklist : buildDefaultChecklist("pre");
  const preDone = Boolean(saved?.preChecklist?.length && saved.preChecklist.every((i) => i.completed));
  const postDone = Boolean(saved?.postChecklist?.length && saved.postChecklist.every((i) => i.completed));
  const legacyAllDone = preDone && postDone;

  const duringChecklist = saved?.duringChecklist?.length
    ? saved.duringChecklist
    : DEFAULT_DURING_ITEMS.map((item) => ({ ...item, completed: legacyAllDone }));

  let postChecklist: JourneyChecklistItem[];
  if (!saved?.postChecklist?.length) {
    postChecklist = buildDefaultChecklist("post");
  } else if (
    saved.postTemplateVersion === POST_TEMPLATE_VERSION &&
    !saved.postChecklist.some((i) => DEPRECATED_POST_IDS.has(i.id))
  ) {
    postChecklist = saved.postChecklist;
  } else {
    const byId = new Map(saved.postChecklist.map((i) => [i.id, i]));
    const defaults = DEFAULT_POST_ITEMS.map((def) => {
      const prev = byId.get(def.id);
      return prev
        ? { ...def, completed: Boolean(prev.completed), ...(prev.targetDate ? { targetDate: prev.targetDate } : {}), ...(prev.notes ? { notes: prev.notes } : {}) }
        : { ...def, completed: legacyAllDone };
    });
    const custom = saved.postChecklist.filter(
      (i) => i.isDefault === false && !DEPRECATED_POST_IDS.has(i.id) && !DEFAULT_POST_IDS.has(i.id)
    );
    postChecklist = [...defaults, ...custom];
  }

  let mentoringChecklist: JourneyChecklistItem[];
  if (!saved?.mentoringChecklist?.length) {
    mentoringChecklist = buildDefaultChecklist("mentoring");
  } else if (
    saved.mentoringTemplateVersion === MENTORING_TEMPLATE_VERSION &&
    !saved.mentoringChecklist.some((i) => DEPRECATED_MENTORING_IDS.has(i.id))
  ) {
    mentoringChecklist = saved.mentoringChecklist;
  } else {
    const byId = new Map(saved.mentoringChecklist.map((i) => [i.id, i]));
    const defaults = DEFAULT_MENTORING_ITEMS.map((def) => {
      const prev = byId.get(def.id);
      return { ...def, completed: Boolean(prev?.completed), ...(prev?.targetDate ? { targetDate: prev.targetDate } : {}), ...(prev?.notes ? { notes: prev.notes } : {}) };
    });
    const custom = saved.mentoringChecklist.filter(
      (i) => i.isDefault === false && !DEPRECATED_MENTORING_IDS.has(i.id) && !DEFAULT_MENTORING_IDS.has(i.id)
    );
    mentoringChecklist = [...defaults, ...custom];
  }

  return {
    batchId,
    batchName: saved?.batchName || batchName,
    startDate: saved?.startDate || fallbackStart || "",
    endDate: saved?.endDate || fallbackEnd || "",
    preChecklist,
    duringChecklist,
    postChecklist,
    mentoringChecklist,
  };
}

function resolveTargetYmd(
  phase: JourneyPhase,
  item: Pick<JourneyChecklistItem, "targetDate" | "dueOffsetDays">,
  startDate?: string,
  endDate?: string
): string | null {
  if (isValidYmd(item.targetDate)) return item.targetDate.trim();
  if (phase === "during" && item.dueOffsetDays === 24 && isValidYmd(endDate)) return endDate.trim();
  const anchor =
    phase === "pre" || phase === "during" ? startDate : isValidYmd(endDate) ? endDate : startDate;
  if (!isValidYmd(anchor) || item.dueOffsetDays === undefined) return null;
  return addDaysYmd(anchor.trim(), item.dueOffsetDays);
}

function sanitizeReminderConfig(raw?: Partial<JourneyReminderConfig>): JourneyReminderConfig {
  const email =
    typeof raw?.recipientEmail === "string" && raw.recipientEmail.trim().includes("@")
      ? raw.recipientEmail.trim()
      : DEFAULT_REMINDER_RECIPIENT;
  const daysRaw = Number(raw?.daysBeforeTarget);
  const daysBeforeTarget =
    Number.isFinite(daysRaw) && daysRaw >= 0 && daysRaw <= 30
      ? Math.floor(daysRaw)
      : DEFAULT_REMINDER_DAYS_BEFORE;
  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : true,
    recipientEmail: email,
    ccEmail: typeof raw?.ccEmail === "string" ? raw.ccEmail.trim() : "",
    daysBeforeTarget,
    senderId: typeof raw?.senderId === "string" && raw.senderId ? raw.senderId : "gaurav",
  };
}

function buildReminderHtml(params: {
  batchName: string;
  phase: JourneyPhase;
  item: JourneyChecklistItem;
  targetDate: string;
  reminderDate: string;
  daysBeforeTarget: number;
  startDate?: string;
  endDate?: string;
}): string {
  const phaseLabel = getPhaseLabel(params.phase);
  const targetDisplay = formatYmdReadable(params.targetDate);
  const startDisplay = params.startDate ? formatYmdReadable(params.startDate) : "Not set";
  const endDisplay = params.endDate ? formatYmdReadable(params.endDate) : "Not set";
  const portalUrl = (process.env.APP_URL || "https://erickson-portal.vercel.app").replace(/\/$/, "");
  const safeDesc = (params.item.description || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeNotes = (params.item.notes || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  return `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <div style="background:linear-gradient(135deg,#0f172a 0%,#1d4ed8 100%);padding:22px 26px;color:#ffffff;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#bfdbfe;margin-bottom:6px;">
            Erickson Coaching India · Batch Journey Reminder
          </div>
          <h2 style="margin:0;font-size:20px;line-height:1.3;font-weight:700;">${params.item.title}</h2>
          <p style="margin:6px 0 0;font-size:13px;color:#dbeafe;">
            ${params.batchName} &bull; ${phaseLabel}${params.item.dayReference ? ` &bull; ${params.item.dayReference}` : ""}
          </p>
        </div>
        <div style="padding:24px 26px;">
          <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:14px 16px;margin-bottom:18px;">
            <div style="font-size:12px;font-weight:700;color:#92400e;text-transform:uppercase;letter-spacing:0.04em;">
              Action Due in ${params.daysBeforeTarget} Day${params.daysBeforeTarget === 1 ? "" : "s"} (or Upcoming)
            </div>
            <div style="font-size:16px;font-weight:800;color:#78350f;margin-top:4px;">Target Date: ${targetDisplay}</div>
            <div style="font-size:12px;color:#92400e;margin-top:2px;">
              Automated -${params.daysBeforeTarget} day reminder scheduled for ${formatYmdReadable(params.reminderDate)}.
            </div>
          </div>
          ${safeDesc ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">${safeDesc}</p>` : ""}
          <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;width:150px;">Batch</td><td style="padding:8px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;">${params.batchName}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Journey Phase</td><td style="padding:8px 0;font-weight:600;color:#0f172a;border-bottom:1px solid #f1f5f9;">${phaseLabel}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Batch Start / End</td><td style="padding:8px 0;color:#334155;border-bottom:1px solid #f1f5f9;">${startDisplay} &rarr; ${endDisplay}</td></tr>
            ${params.item.timingLabel ? `<tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Timing Window</td><td style="padding:8px 0;color:#334155;border-bottom:1px solid #f1f5f9;">${params.item.timingLabel}</td></tr>` : ""}
            ${safeNotes ? `<tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Recorded Notes</td><td style="padding:8px 0;color:#334155;border-bottom:1px solid #f1f5f9;">${safeNotes}</td></tr>` : ""}
          </table>
          <p style="margin:0 0 18px;font-size:13px;color:#475569;">Please complete this checklist milestone and mark it complete in <strong>Operations &rarr; Journey</strong>.</p>
          <a href="${portalUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:10px;">Open Erickson Portal</a>
        </div>
      </div>
    </div>
  `;
}

async function resolveMailTransporter(fbDb: any, senderId?: string) {
  let s1User = (process.env.GMAIL_USER || "marketing@xmonks.com").trim();
  let s1Pass = (process.env.GMAIL_APP_PASSWORD || "").trim();
  let s1Name = "Gaurav Arora";
  let s2User = (process.env.SENDER2_USER || "saurav@erickson.co.in").trim();
  if (!s2User.includes("@")) s2User = "saurav@erickson.co.in";
  let s2Pass = (process.env.SENDER2_APP_PASSWORD || "").trim();
  let s2Name = "Saurav Tiwari";

  try {
    const emailSnap = await getDoc(doc(fbDb, "settings", "emailConfig"));
    if (emailSnap.exists()) {
      const d = emailSnap.data();
      if (d.sender1User && typeof d.sender1User === "string") s1User = d.sender1User.trim();
      if (d.sender1Password && typeof d.sender1Password === "string") s1Pass = d.sender1Password.trim().replace(/\s+/g, "");
      if (d.sender1Name && typeof d.sender1Name === "string") s1Name = d.sender1Name.trim();
      if (d.sender2User && typeof d.sender2User === "string") s2User = d.sender2User.trim();
      if (d.sender2Password && typeof d.sender2Password === "string") s2Pass = d.sender2Password.trim().replace(/\s+/g, "");
      if (d.sender2Name && typeof d.sender2Name === "string") s2Name = d.sender2Name.trim();
    }
  } catch (e) {
    console.warn("Could not read settings/emailConfig in schedule handler:", e);
  }

  const isSaurav = senderId === "saurav";
  const user = isSaurav ? s2User : s1User;
  const pass = (isSaurav ? s2Pass : s1Pass).replace(/\s+/g, "");
  const name = isSaurav ? s2Name : s1Name;
  if (!user || !pass) {
    throw new Error(`Gmail App Password is not configured for ${name} (${user || "no email"}).`);
  }
  return {
    transporter: nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass },
    }),
    fromEmail: user,
    fromName: name,
  };
}

export const POST = handleSchedule(async (metadata) => {
  console.log(
    `[Vercel Schedule] Running ${metadata.name} (executionId=${metadata.executionId}, scheduledAt=${metadata.scheduledAt.toISOString()})`
  );

  const fbDb = getFirestoreDb();
  const [remSnap, journeysSnap, roiSnap] = await Promise.all([
    getDoc(doc(fbDb, "settings", "journeyReminders")),
    getDoc(doc(fbDb, "settings", "batchJourneys")),
    getDoc(doc(fbDb, "settings", "roiData")),
  ]);

  const remData = remSnap.exists() ? remSnap.data() : {};
  const processedExecutionIds: Record<string, string> =
    remData?.processedExecutionIds && typeof remData.processedExecutionIds === "object"
      ? { ...remData.processedExecutionIds }
      : {};

  if (processedExecutionIds[metadata.executionId]) {
    console.log(`[Vercel Schedule] Skipping duplicate executionId=${metadata.executionId}`);
    return;
  }

  const config = sanitizeReminderConfig(remData?.config || DEFAULT_REMINDER_CONFIG);
  const nowIso = new Date().toISOString();
  const todayIst = getTodayIstYmd();

  if (!config.enabled) {
    await setDoc(
      doc(fbDb, "settings", "journeyReminders"),
      {
        lastRunAt: nowIso,
        lastRunSummary: `Vercel Schedule (${metadata.executionId}): Auto-reminders paused in settings.`,
      },
      { merge: true }
    );
    return;
  }

  const sentKeys: Record<string, SentReminderRecord> =
    remData?.sentKeys && typeof remData.sentKeys === "object" ? { ...remData.sentKeys } : {};
  const recentLogs: SentReminderRecord[] = Array.isArray(remData?.recentLogs) ? [...remData.recentLogs] : [];
  const savedJourneys: Record<string, Partial<BatchJourneyRecord>> =
    journeysSnap.exists() && journeysSnap.data()?.journeys ? journeysSnap.data().journeys : {};
  const roiBatches: Array<{ id?: string; name?: string; startDate?: string; endDate?: string }> =
    roiSnap.exists() && Array.isArray(roiSnap.data()?.batches) ? roiSnap.data().batches : [];

  const batchMetaMap = new Map<string, { id: string; name: string; startDate: string; endDate: string }>();
  DEFAULT_BATCH_RECORDS.forEach((b) =>
    batchMetaMap.set(b.id, { id: b.id, name: b.name, startDate: b.startDate, endDate: "" })
  );
  roiBatches.forEach((b) => {
    const id = String(b.id || "").trim();
    if (!id) return;
    const existing = batchMetaMap.get(id);
    batchMetaMap.set(id, {
      id,
      name: b.name || existing?.name || `Batch ${id}`,
      startDate: b.startDate || existing?.startDate || "",
      endDate: b.endDate || existing?.endDate || "",
    });
  });
  Object.entries(savedJourneys).forEach(([id, j]) => {
    const existing = batchMetaMap.get(id);
    batchMetaMap.set(id, {
      id,
      name: j.batchName || existing?.name || `Batch ${id}`,
      startDate: j.startDate || existing?.startDate || "",
      endDate: j.endDate || existing?.endDate || "",
    });
  });

  const resolvedBatches = Array.from(batchMetaMap.values())
    .sort((a, b) => {
      const na = parseInt(a.id, 10);
      const nb = parseInt(b.id, 10);
      return !Number.isNaN(na) && !Number.isNaN(nb) ? nb - na : b.id.localeCompare(a.id);
    })
    .map((m) => resolveBatchRecord(m.id, m.name, m.startDate, m.endDate, savedJourneys[m.id]));

  const dueItems: Array<{
    key: string;
    batchId: string;
    batchName: string;
    phase: JourneyPhase;
    item: JourneyChecklistItem;
    startDate: string;
    endDate: string;
    targetDate: string;
    reminderDate: string;
  }> = [];

  let checkedCount = 0;
  const phases: JourneyPhase[] = ["pre", "during", "post", "mentoring"];
  for (const journey of resolvedBatches) {
    for (const phase of phases) {
      const list =
        phase === "pre"
          ? journey.preChecklist
          : phase === "during"
          ? journey.duringChecklist
          : phase === "post"
          ? journey.postChecklist
          : journey.mentoringChecklist;
      for (const item of list) {
        const targetDate = resolveTargetYmd(phase, item, journey.startDate, journey.endDate);
        if (!targetDate) continue;
        checkedCount += 1;
        if (item.completed) continue;
        const reminderDate = addDaysYmd(targetDate, -Math.max(0, Math.floor(config.daysBeforeTarget)));
        const key = `${journey.batchId}|${phase}|${item.id}|${targetDate}`;
        if (sentKeys[key]) continue;
        if (todayIst >= reminderDate && todayIst <= targetDate) {
          dueItems.push({
            key,
            batchId: journey.batchId,
            batchName: journey.batchName,
            phase,
            item,
            startDate: journey.startDate || "",
            endDate: journey.endDate || "",
            targetDate,
            reminderDate,
          });
        }
      }
    }
  }

  const executionEntries = Object.entries(processedExecutionIds).slice(-49);
  const nextExecutionIds: Record<string, string> = Object.fromEntries(executionEntries);
  nextExecutionIds[metadata.executionId] = nowIso;

  if (dueItems.length === 0) {
    await setDoc(
      doc(fbDb, "settings", "journeyReminders"),
      {
        config,
        processedExecutionIds: nextExecutionIds,
        lastRunAt: nowIso,
        lastRunSummary: `Checked ${checkedCount} scheduled items (${todayIst} IST, via Vercel Schedule) · 0 due right now.`,
      },
      { merge: true }
    );
    return;
  }

  const mail = await resolveMailTransporter(fbDb, config.senderId);
  const updatedSentKeys = { ...sentKeys };
  const updatedLogs = [...recentLogs];
  const errors: string[] = [];
  let sentCount = 0;

  for (const entry of dueItems.slice(0, 25)) {
    try {
      const subject = `[Reminder -${config.daysBeforeTarget}d · Target ${formatYmdReadable(entry.targetDate)}] ${entry.item.title} · ${entry.batchName}`;
      const html = buildReminderHtml({
        batchName: entry.batchName,
        phase: entry.phase,
        item: entry.item,
        targetDate: entry.targetDate,
        reminderDate: entry.reminderDate,
        daysBeforeTarget: config.daysBeforeTarget,
        startDate: entry.startDate,
        endDate: entry.endDate,
      });

      await mail.transporter.sendMail({
        from: `"${mail.fromName}" <${mail.fromEmail}>`,
        to: config.recipientEmail,
        cc: config.ccEmail || undefined,
        subject,
        html,
      });

      const sentRecord: SentReminderRecord = {
        key: entry.key,
        batchId: entry.batchId,
        batchName: entry.batchName,
        phase: entry.phase,
        itemId: entry.item.id,
        itemTitle: entry.item.title,
        targetDate: entry.targetDate,
        reminderDate: entry.reminderDate,
        recipient: config.recipientEmail,
        sentAt: new Date().toISOString(),
        triggerType: "auto",
      };
      updatedSentKeys[entry.key] = sentRecord;
      updatedLogs.unshift(sentRecord);
      sentCount += 1;

      const logDocRef = doc(fbDb, "settings", "activityLogs");
      await runTransaction(fbDb, async (tx) => {
        const snap = await tx.get(logDocRef);
        const existing = snap.exists() && Array.isArray(snap.data()?.entries) ? snap.data().entries : [];
        const newEntry = {
          id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          timestamp: new Date().toISOString(),
          actor: "system",
          actorRole: "system",
          area: "journey",
          action: "Sent checklist reminder email",
          summary: `Sent -${config.daysBeforeTarget}d reminder to ${config.recipientEmail} for "${entry.item.title}" (${entry.batchName}, Target: ${formatYmdReadable(entry.targetDate)})`,
          targetId: entry.batchId,
          targetLabel: entry.batchName,
        };
        tx.set(logDocRef, { entries: [newEntry, ...existing].slice(0, 400), updatedAt: new Date().toISOString() }, { merge: true });
      });
    } catch (sendErr: any) {
      errors.push(`${entry.batchName} / ${entry.item.title}: ${sendErr?.message || "Send failed"}`);
    }
  }

  const summaryText = `Sent ${sentCount} reminder email(s) to ${config.recipientEmail} (${todayIst} IST, via Vercel Schedule)${errors.length ? ` · ${errors.length} failed` : ""}.`;
  await setDoc(
    doc(fbDb, "settings", "journeyReminders"),
    {
      config,
      sentKeys: updatedSentKeys,
      recentLogs: updatedLogs.slice(0, 100),
      processedExecutionIds: nextExecutionIds,
      lastRunAt: new Date().toISOString(),
      lastRunSummary: summaryText,
    },
    { merge: true }
  );

  if (errors.length > 0 && sentCount === 0) {
    throw new Error(errors.join("; "));
  }
});

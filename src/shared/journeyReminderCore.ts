import { doc, getDoc, runTransaction, setDoc } from "firebase/firestore";
import {
  addDaysYmd,
  BatchJourneyRecord,
  buildReminderKey,
  DEFAULT_BATCH_RECORDS,
  DEFAULT_REMINDER_CONFIG,
  DEFAULT_REMINDER_DAYS_BEFORE,
  DEFAULT_REMINDER_RECIPIENT,
  formatYmdReadable,
  getPhaseLabel,
  getTodayIstYmd,
  JourneyChecklistItem,
  JourneyPhase,
  JourneyReminderConfig,
  resolveBatchJourneyRecord,
  resolveItemReminderYmd,
  resolveItemTargetYmd,
  SentReminderRecord,
} from "./journeySchedule";
import { resolvePortalPublicUrl, sendMailWithFallback } from "./emailTransport";

const MAX_ITEMS_PER_SWEEP = 60;
const CATCH_UP_GRACE_DAYS = 7;
const SENT_KEYS_RETENTION_DAYS = 180;
const CLAIM_TTL_MS = 5 * 60 * 1000;

export type ReminderStatus =
  | "completed"
  | "sent"
  | "due_now"
  | "scheduled"
  | "past_unnotified";

export interface StoredReminderEntry extends SentReminderRecord {
  status?: "sending" | "sent";
  claimedAtMs?: number;
  claimOwner?: string;
}

export interface ScheduledJourneyReminderItem {
  key: string;
  batchId: string;
  batchName: string;
  phase: JourneyPhase;
  item: JourneyChecklistItem;
  startDate: string;
  endDate: string;
  targetDate: string;
  reminderDate: string;
  isCatchUp: boolean;
  status: ReminderStatus;
  sentRecord?: SentReminderRecord;
}

export function sanitizeReminderConfig(
  raw?: Partial<JourneyReminderConfig>
): JourneyReminderConfig {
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

export function pruneSentKeysMap(
  rawSentKeys: Record<string, StoredReminderEntry>,
  todayIst: string
): Record<string, StoredReminderEntry> {
  const cutoffYmd = addDaysYmd(todayIst, -SENT_KEYS_RETENTION_DAYS);
  const cutoffMs = Date.now() - SENT_KEYS_RETENTION_DAYS * 86_400_000;
  const pruned: Record<string, StoredReminderEntry> = {};

  for (const [k, rec] of Object.entries(rawSentKeys || {})) {
    if (!rec || typeof rec !== "object") continue;
    // Drop abandoned in-flight claims older than 5 minutes
    if (rec.status === "sending") {
      if (rec.claimedAtMs && Date.now() - rec.claimedAtMs < CLAIM_TTL_MS) {
        pruned[k] = rec;
      }
      continue;
    }
    const targetOk = rec.targetDate && rec.targetDate >= cutoffYmd;
    const sentMs = rec.sentAt ? Date.parse(rec.sentAt) : NaN;
    const sentOk = Number.isFinite(sentMs) && sentMs >= cutoffMs;
    if (targetOk || sentOk) {
      pruned[k] = rec;
    }
  }
  return pruned;
}

export async function appendReminderActivityLog(
  fbDb: any,
  entryInput: {
    action: string;
    summary: string;
    targetId?: string;
    targetLabel?: string;
    details?: Record<string, string | number | boolean>;
  }
) {
  if (!fbDb) return;
  try {
    const logDocRef = doc(fbDb, "settings", "activityLogs");
    await runTransaction(fbDb, async (tx) => {
      const snap = await tx.get(logDocRef);
      const existing =
        snap.exists() && Array.isArray(snap.data()?.entries) ? snap.data().entries : [];
      const newEntry = {
        id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        actor: "system",
        actorRole: "system",
        area: "journey",
        action: entryInput.action,
        summary: entryInput.summary,
        ...(entryInput.targetId ? { targetId: entryInput.targetId } : {}),
        ...(entryInput.targetLabel ? { targetLabel: entryInput.targetLabel } : {}),
        ...(entryInput.details ? { details: entryInput.details } : {}),
      };
      tx.set(
        logDocRef,
        { entries: [newEntry, ...existing].slice(0, 400), updatedAt: new Date().toISOString() },
        { merge: true }
      );
    });
  } catch (e) {
    console.warn("Could not write reminder activity log:", e);
  }
}

export function buildChecklistReminderEmailHtml(params: {
  batchName: string;
  phase: JourneyPhase;
  item: JourneyChecklistItem;
  targetDate: string;
  reminderDate: string;
  daysBeforeTarget: number;
  startDate?: string;
  endDate?: string;
  isTest?: boolean;
  isCatchUp?: boolean;
}): string {
  const phaseLabel = getPhaseLabel(params.phase);
  const targetDisplay = formatYmdReadable(params.targetDate);
  const startDisplay = params.startDate ? formatYmdReadable(params.startDate) : "Not set";
  const endDisplay = params.endDate ? formatYmdReadable(params.endDate) : "Not set";
  const portalUrl = resolvePortalPublicUrl();
  const safeDesc = (params.item.description || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeNotes = (params.item.notes || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const headingBadge = params.isTest
    ? "TEST REMINDER · "
    : params.isCatchUp
    ? "CATCH-UP REMINDER · "
    : "";

  const urgencyHeading = params.isCatchUp
    ? "Action Past / Due Target Date (Catch-Up Alert)"
    : `Action Due in ${params.daysBeforeTarget} Day${params.daysBeforeTarget === 1 ? "" : "s"} (or Upcoming)`;

  return `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <div style="background:linear-gradient(135deg,#0f172a 0%,#1d4ed8 100%);padding:22px 26px;color:#ffffff;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#bfdbfe;margin-bottom:6px;">
            ${headingBadge}Erickson Coaching India · Batch Journey Reminder
          </div>
          <h2 style="margin:0;font-size:20px;line-height:1.3;font-weight:700;">
            ${params.item.title}
          </h2>
          <p style="margin:6px 0 0;font-size:13px;color:#dbeafe;">
            ${params.batchName} &bull; ${phaseLabel}${params.item.dayReference ? ` &bull; ${params.item.dayReference}` : ""}
          </p>
        </div>

        <div style="padding:24px 26px;">
          <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:14px 16px;margin-bottom:18px;">
            <div style="font-size:12px;font-weight:700;color:#92400e;text-transform:uppercase;letter-spacing:0.04em;">
              ${urgencyHeading}
            </div>
            <div style="font-size:16px;font-weight:800;color:#78350f;margin-top:4px;">
              Target Date: ${targetDisplay}
            </div>
            <div style="font-size:12px;color:#92400e;margin-top:2px;">
              Automated -${params.daysBeforeTarget} day reminder scheduled for ${formatYmdReadable(params.reminderDate)}.
            </div>
          </div>

          ${
            safeDesc
              ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">${safeDesc}</p>`
              : ""
          }

          <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
            <tr>
              <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;width:150px;">Batch</td>
              <td style="padding:8px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;">${params.batchName}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Journey Phase</td>
              <td style="padding:8px 0;font-weight:600;color:#0f172a;border-bottom:1px solid #f1f5f9;">${phaseLabel}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Batch Start / End</td>
              <td style="padding:8px 0;color:#334155;border-bottom:1px solid #f1f5f9;">${startDisplay} &rarr; ${endDisplay}</td>
            </tr>
            ${
              params.item.timingLabel
                ? `<tr>
                    <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Timing Window</td>
                    <td style="padding:8px 0;color:#334155;border-bottom:1px solid #f1f5f9;">${params.item.timingLabel}</td>
                  </tr>`
                : ""
            }
            ${
              safeNotes
                ? `<tr>
                    <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Recorded Notes</td>
                    <td style="padding:8px 0;color:#334155;border-bottom:1px solid #f1f5f9;">${safeNotes}</td>
                  </tr>`
                : ""
            }
          </table>

          <p style="margin:0 0 18px;font-size:13px;color:#475569;">
            Please complete this checklist milestone and mark it complete in <strong>Operations &rarr; Journey</strong>.
          </p>

          <a href="${portalUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:10px;">
            Open Erickson Portal
          </a>
        </div>
      </div>
    </div>
  `;
}

export async function loadJourneyReminderContext(fbDb: any) {
  if (!fbDb) {
    throw new Error("Server-side Firebase is not initialized.");
  }

  const [remSnap, journeysSnap, roiSnap] = await Promise.all([
    getDoc(doc(fbDb, "settings", "journeyReminders")),
    getDoc(doc(fbDb, "settings", "batchJourneys")),
    getDoc(doc(fbDb, "settings", "roiData")),
  ]);

  const remData = remSnap.exists() ? remSnap.data() : {};
  const config = sanitizeReminderConfig(remData?.config || DEFAULT_REMINDER_CONFIG);
  const rawSentKeys: Record<string, StoredReminderEntry> =
    remData?.sentKeys && typeof remData.sentKeys === "object" ? { ...remData.sentKeys } : {};
  const recentLogs: SentReminderRecord[] = Array.isArray(remData?.recentLogs)
    ? [...remData.recentLogs]
    : [];

  const savedJourneys: Record<string, Partial<BatchJourneyRecord>> =
    journeysSnap.exists() && journeysSnap.data()?.journeys ? journeysSnap.data().journeys : {};
  const roiBatches: Array<{ id?: string; name?: string; startDate?: string; endDate?: string }> =
    roiSnap.exists() && Array.isArray(roiSnap.data()?.batches) ? roiSnap.data().batches : [];

  const batchMetaMap = new Map<
    string,
    { id: string; name: string; startDate: string; endDate: string }
  >();

  DEFAULT_BATCH_RECORDS.forEach((b) => {
    batchMetaMap.set(b.id, { id: b.id, name: b.name, startDate: b.startDate, endDate: "" });
  });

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

  const todayIst = getTodayIstYmd();
  const resolvedBatches = Array.from(batchMetaMap.values())
    .sort((a, b) => {
      const na = parseInt(a.id, 10);
      const nb = parseInt(b.id, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
      return b.id.localeCompare(a.id);
    })
    .map((meta) =>
      resolveBatchJourneyRecord(meta.id, meta.name, meta.startDate, meta.endDate, savedJourneys[meta.id])
    );

  const scheduleItems: ScheduledJourneyReminderItem[] = [];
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
        const targetDate = resolveItemTargetYmd(phase, item, journey.startDate, journey.endDate);
        if (!targetDate) continue;
        const reminderDate =
          resolveItemReminderYmd(targetDate, config.daysBeforeTarget) || targetDate;
        const catchUpEndDate = addDaysYmd(targetDate, CATCH_UP_GRACE_DAYS);
        const key = buildReminderKey(journey.batchId, phase, item.id, targetDate);
        const stored = rawSentKeys[key];
        const isSent = Boolean(stored && stored.status !== "sending");
        const isCatchUp = todayIst > targetDate && todayIst <= catchUpEndDate;

        let status: ReminderStatus;
        if (item.completed) {
          status = "completed";
        } else if (isSent) {
          status = "sent";
        } else if (todayIst >= reminderDate && todayIst <= catchUpEndDate) {
          status = "due_now";
        } else if (todayIst < reminderDate) {
          status = "scheduled";
        } else {
          status = "past_unnotified";
        }

        scheduleItems.push({
          key,
          batchId: journey.batchId,
          batchName: journey.batchName,
          phase,
          item,
          startDate: journey.startDate || "",
          endDate: journey.endDate || "",
          targetDate,
          reminderDate,
          isCatchUp,
          status,
          ...(isSent && stored ? { sentRecord: stored } : {}),
        });
      }
    }
  }

  return {
    config,
    sentKeys: rawSentKeys,
    recentLogs,
    lastRunAt: remData?.lastRunAt || null,
    lastRunSummary: remData?.lastRunSummary || null,
    lastErrorAt: remData?.lastErrorAt || null,
    lastErrorMessage: remData?.lastErrorMessage || null,
    todayIst,
    scheduleItems,
    resolvedBatches,
  };
}

async function claimExecutionIdTx(fbDb: any, executionId: string): Promise<boolean> {
  const docRef = doc(fbDb, "settings", "journeyReminders");
  return runTransaction(fbDb, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists() ? snap.data() : {};
    const existingIds: Record<string, string> =
      data?.processedExecutionIds && typeof data.processedExecutionIds === "object"
        ? { ...data.processedExecutionIds }
        : {};
    if (existingIds[executionId]) {
      return false;
    }
    const entries = Object.entries(existingIds).slice(-49);
    const nextIds: Record<string, string> = Object.fromEntries(entries);
    nextIds[executionId] = new Date().toISOString();
    tx.set(docRef, { processedExecutionIds: nextIds }, { merge: true });
    return true;
  });
}

async function claimReminderKeyTx(
  fbDb: any,
  entry: ScheduledJourneyReminderItem,
  recipient: string,
  ownerId: string,
  todayIst: string
): Promise<boolean> {
  const docRef = doc(fbDb, "settings", "journeyReminders");
  return runTransaction(fbDb, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists() ? snap.data() : {};
    const rawKeys: Record<string, StoredReminderEntry> =
      data?.sentKeys && typeof data.sentKeys === "object" ? { ...data.sentKeys } : {};
    const sentKeys = pruneSentKeysMap(rawKeys, todayIst);

    const existing = sentKeys[entry.key];
    if (existing) {
      if (existing.status !== "sending") return false;
      if (existing.claimedAtMs && Date.now() - existing.claimedAtMs < CLAIM_TTL_MS) {
        return false;
      }
    }

    sentKeys[entry.key] = {
      key: entry.key,
      batchId: entry.batchId,
      batchName: entry.batchName,
      phase: entry.phase,
      itemId: entry.item.id,
      itemTitle: entry.item.title,
      targetDate: entry.targetDate,
      reminderDate: entry.reminderDate,
      recipient,
      sentAt: new Date().toISOString(),
      triggerType: "auto",
      status: "sending",
      claimedAtMs: Date.now(),
      claimOwner: ownerId,
    };

    tx.set(docRef, { sentKeys }, { merge: true });
    return true;
  });
}

export async function finalizeReminderKeyTx(
  fbDb: any,
  sentRecord: SentReminderRecord,
  todayIst: string,
  summaryOverride?: string
): Promise<void> {
  const docRef = doc(fbDb, "settings", "journeyReminders");
  await runTransaction(fbDb, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists() ? snap.data() : {};
    const rawKeys: Record<string, StoredReminderEntry> =
      data?.sentKeys && typeof data.sentKeys === "object" ? { ...data.sentKeys } : {};
    const sentKeys = pruneSentKeysMap(rawKeys, todayIst);
    const existingLogs: SentReminderRecord[] = Array.isArray(data?.recentLogs)
      ? [...data.recentLogs]
      : [];

    sentKeys[sentRecord.key] = {
      ...sentRecord,
      status: "sent",
    };

    const nextLogs = [sentRecord, ...existingLogs].slice(0, 100);
    tx.set(
      docRef,
      {
        sentKeys,
        recentLogs: nextLogs,
        lastRunAt: new Date().toISOString(),
        ...(summaryOverride ? { lastRunSummary: summaryOverride } : {}),
      },
      { merge: true }
    );
  });
}

async function releaseReminderClaimTx(
  fbDb: any,
  key: string,
  errorMessage: string
): Promise<void> {
  const docRef = doc(fbDb, "settings", "journeyReminders");
  await runTransaction(fbDb, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists() ? snap.data() : {};
    const rawKeys: Record<string, StoredReminderEntry> =
      data?.sentKeys && typeof data.sentKeys === "object" ? { ...data.sentKeys } : {};
    if (rawKeys[key]?.status === "sending") {
      delete rawKeys[key];
    }
    tx.set(
      docRef,
      {
        sentKeys: rawKeys,
        lastErrorAt: new Date().toISOString(),
        lastErrorMessage: errorMessage,
      },
      { merge: true }
    );
  });
}

export async function runJourneyReminderSweep(
  fbDb: any,
  options: {
    triggerType: "auto" | "manual" | "cron" | "vercel-schedule";
    executionId?: string;
  }
) {
  if (!fbDb) {
    return {
      skipped: true,
      reason: "Firebase not initialized",
      sentCount: 0,
      errors: [] as string[],
      remainingDue: 0,
    };
  }

  const { triggerType, executionId } = options;

  if (executionId) {
    const claimedExec = await claimExecutionIdTx(fbDb, executionId);
    if (!claimedExec) {
      return {
        skipped: true,
        reason: `Duplicate executionId=${executionId}`,
        sentCount: 0,
        errors: [] as string[],
        remainingDue: 0,
      };
    }
  }

  const ctx = await loadJourneyReminderContext(fbDb);
  const nowIso = new Date().toISOString();

  if (!ctx.config.enabled && triggerType !== "manual") {
    await setDoc(
      doc(fbDb, "settings", "journeyReminders"),
      {
        lastRunAt: nowIso,
        lastRunSummary: `Auto-reminders paused in settings (${triggerType}).`,
      },
      { merge: true }
    );
    return {
      skipped: true,
      reason: "Auto-reminders disabled",
      sentCount: 0,
      errors: [] as string[],
      remainingDue: 0,
    };
  }

  // Sort by earliest targetDate first so closest deadlines are never starved
  const allDue = ctx.scheduleItems
    .filter((entry) => entry.status === "due_now")
    .sort(
      (a, b) =>
        a.targetDate.localeCompare(b.targetDate) ||
        a.reminderDate.localeCompare(b.reminderDate)
    );

  if (allDue.length === 0) {
    const prunedSentKeys = pruneSentKeysMap(ctx.sentKeys, ctx.todayIst);
    await setDoc(
      doc(fbDb, "settings", "journeyReminders"),
      {
        config: ctx.config,
        sentKeys: prunedSentKeys,
        lastRunAt: nowIso,
        lastRunSummary: `Checked ${ctx.scheduleItems.length} scheduled items (${ctx.todayIst} IST, via ${triggerType}) · 0 due right now.`,
      },
      { merge: true }
    );
    return {
      skipped: false,
      sentCount: 0,
      checked: ctx.scheduleItems.length,
      errors: [] as string[],
      remainingDue: 0,
    };
  }

  const batchDue = allDue.slice(0, MAX_ITEMS_PER_SWEEP);
  const remainingDue = Math.max(0, allDue.length - batchDue.length);
  const ownerId = `${triggerType}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const errors: string[] = [];
  let sentCount = 0;

  for (const entry of batchDue) {
    const claimed = await claimReminderKeyTx(
      fbDb,
      entry,
      ctx.config.recipientEmail,
      ownerId,
      ctx.todayIst
    );
    if (!claimed) continue;

    try {
      const catchUpPrefix = entry.isCatchUp ? "[Catch-Up] " : "";
      const subject = `${catchUpPrefix}[Reminder -${ctx.config.daysBeforeTarget}d · Target ${formatYmdReadable(entry.targetDate)}] ${entry.item.title} · ${entry.batchName}`;
      const html = buildChecklistReminderEmailHtml({
        batchName: entry.batchName,
        phase: entry.phase,
        item: entry.item,
        targetDate: entry.targetDate,
        reminderDate: entry.reminderDate,
        daysBeforeTarget: ctx.config.daysBeforeTarget,
        startDate: entry.startDate,
        endDate: entry.endDate,
        isCatchUp: entry.isCatchUp,
      });

      const sendRes = await sendMailWithFallback(fbDb, {
        senderId: ctx.config.senderId || "gaurav",
        to: ctx.config.recipientEmail,
        cc: ctx.config.ccEmail || undefined,
        subject,
        html,
        allowFallback: true,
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
        recipient: ctx.config.recipientEmail,
        sentAt: new Date().toISOString(),
        triggerType: triggerType === "manual" ? "manual" : "auto",
      };

      await finalizeReminderKeyTx(fbDb, sentRecord, ctx.todayIst);
      sentCount += 1;

      await appendReminderActivityLog(fbDb, {
        action: "Sent checklist reminder email",
        summary: `Sent -${ctx.config.daysBeforeTarget}d${entry.isCatchUp ? " catch-up" : ""} reminder to ${ctx.config.recipientEmail} for "${entry.item.title}" (${entry.batchName}, Target: ${formatYmdReadable(entry.targetDate)})${sendRes.usedFallback ? ` via fallback ${sendRes.deliveredVia}` : ""}`,
        targetId: entry.batchId,
        targetLabel: entry.batchName,
        details: {
          phase: entry.phase,
          itemId: entry.item.id,
          targetDate: entry.targetDate,
          recipient: ctx.config.recipientEmail,
          deliveredVia: sendRes.deliveredVia,
          usedFallback: sendRes.usedFallback,
        },
      });

      await new Promise((r) => setTimeout(r, 120));
    } catch (sendErr: any) {
      const msg = `${entry.batchName} / ${entry.item.title}: ${sendErr?.message || "Send failed"}`;
      errors.push(msg);
      await releaseReminderClaimTx(fbDb, entry.key, msg);
      await appendReminderActivityLog(fbDb, {
        action: "Checklist reminder delivery failed",
        summary: `Failed to send reminder to ${ctx.config.recipientEmail} for "${entry.item.title}" (${entry.batchName}): ${sendErr?.message || "Unknown error"}`,
        targetId: entry.batchId,
        targetLabel: entry.batchName,
      });
    }
  }

  const summaryText = `Sent ${sentCount} reminder email(s) to ${ctx.config.recipientEmail} (${ctx.todayIst} IST, via ${triggerType})${
    remainingDue > 0 ? ` · ${remainingDue} more queued` : ""
  }${errors.length ? ` · ${errors.length} failed` : ""}.`;

  await setDoc(
    doc(fbDb, "settings", "journeyReminders"),
    {
      config: ctx.config,
      lastRunAt: new Date().toISOString(),
      lastRunSummary: summaryText,
      ...(errors.length === 0 ? { lastErrorMessage: "" } : {}),
    },
    { merge: true }
  );

  return {
    skipped: false,
    sentCount,
    remainingDue,
    hasMoreDue: remainingDue > 0,
    errors,
    summary: summaryText,
  };
}

import type { Express, Request, Response } from "express";
import { doc, getDoc, runTransaction, setDoc } from "firebase/firestore";
import {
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

export interface TransporterResult {
  transporter: any;
  fromEmail: string;
  fromName: string;
  error: string | null;
}

export function registerJourneyReminderService(
  app: Express,
  deps: {
    getDb: () => any;
    getTransporterForSender: (senderId?: string) => Promise<TransporterResult>;
  }
) {
  let isReminderSweepRunning = false;

  const sanitizeReminderConfig = (raw?: Partial<JourneyReminderConfig>): JourneyReminderConfig => {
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
  };

  async function appendServerActivityLog(entryInput: {
    action: string;
    summary: string;
    targetId?: string;
    targetLabel?: string;
    details?: Record<string, string | number | boolean>;
  }) {
    const fbDb = deps.getDb();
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

  function buildChecklistReminderEmailHtml(params: {
    batchName: string;
    phase: JourneyPhase;
    item: JourneyChecklistItem;
    targetDate: string;
    reminderDate: string;
    daysBeforeTarget: number;
    startDate?: string;
    endDate?: string;
    isTest?: boolean;
  }): string {
    const phaseLabel = getPhaseLabel(params.phase);
    const targetDisplay = formatYmdReadable(params.targetDate);
    const startDisplay = params.startDate ? formatYmdReadable(params.startDate) : "Not set";
    const endDisplay = params.endDate ? formatYmdReadable(params.endDate) : "Not set";
    const portalUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
    const safeDesc = (params.item.description || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const safeNotes = (params.item.notes || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    return `
      <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
          <div style="background:linear-gradient(135deg,#0f172a 0%,#1d4ed8 100%);padding:22px 26px;color:#ffffff;">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#bfdbfe;margin-bottom:6px;">
              ${params.isTest ? "TEST REMINDER · " : ""}Erickson Coaching India · Batch Journey Reminder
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
                Action Due in ${params.daysBeforeTarget} Day${params.daysBeforeTarget === 1 ? "" : "s"} (or Upcoming)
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

  async function loadJourneyReminderContext() {
    const fbDb = deps.getDb();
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
    const sentKeys: Record<string, SentReminderRecord> =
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

    const scheduleItems: Array<{
      key: string;
      batchId: string;
      batchName: string;
      phase: JourneyPhase;
      item: JourneyChecklistItem;
      startDate: string;
      endDate: string;
      targetDate: string;
      reminderDate: string;
      status: "completed" | "sent" | "due_now" | "scheduled" | "past_unnotified";
      sentRecord?: SentReminderRecord;
    }> = [];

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
          const key = buildReminderKey(journey.batchId, phase, item.id, targetDate);
          const sentRecord = sentKeys[key];

          let status: "completed" | "sent" | "due_now" | "scheduled" | "past_unnotified";
          if (item.completed) {
            status = "completed";
          } else if (sentRecord) {
            status = "sent";
          } else if (todayIst >= reminderDate && todayIst <= targetDate) {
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
            status,
            ...(sentRecord ? { sentRecord } : {}),
          });
        }
      }
    }

    return {
      config,
      sentKeys,
      recentLogs,
      lastRunAt: remData?.lastRunAt || null,
      lastRunSummary: remData?.lastRunSummary || null,
      todayIst,
      scheduleItems,
      resolvedBatches,
    };
  }

  async function runDueJourneyReminders(triggerType: "auto" | "manual" | "cron" = "auto") {
    const fbDb = deps.getDb();
    if (!fbDb) {
      return {
        skipped: true,
        reason: "Firebase not initialized",
        sentCount: 0,
        errors: [] as string[],
      };
    }
    if (isReminderSweepRunning) {
      return {
        skipped: true,
        reason: "Reminder sweep already running",
        sentCount: 0,
        errors: [] as string[],
      };
    }

    isReminderSweepRunning = true;
    const errors: string[] = [];
    let sentCount = 0;

    try {
      const ctx = await loadJourneyReminderContext();
      const nowIso = new Date().toISOString();

      if (!ctx.config.enabled && triggerType !== "manual") {
        await setDoc(
          doc(fbDb, "settings", "journeyReminders"),
          {
            lastRunAt: nowIso,
            lastRunSummary: "Auto-reminders paused in settings.",
          },
          { merge: true }
        );
        return { skipped: true, reason: "Auto-reminders disabled", sentCount: 0, errors: [] };
      }

      const dueItems = ctx.scheduleItems.filter((entry) => entry.status === "due_now").slice(0, 25);
      if (dueItems.length === 0) {
        await setDoc(
          doc(fbDb, "settings", "journeyReminders"),
          {
            config: ctx.config,
            lastRunAt: nowIso,
            lastRunSummary: `Checked ${ctx.scheduleItems.length} scheduled items (${ctx.todayIst} IST, via ${triggerType}) · 0 due right now.`,
          },
          { merge: true }
        );
        return {
          skipped: false,
          sentCount: 0,
          checked: ctx.scheduleItems.length,
          errors: [],
        };
      }

      const senderData = await deps.getTransporterForSender(ctx.config.senderId || "gaurav");
      if (!senderData.transporter) {
        const msg = senderData.error || "Email transporter not configured.";
        await setDoc(
          doc(fbDb, "settings", "journeyReminders"),
          {
            lastRunAt: nowIso,
            lastRunSummary: `Failed: ${msg}`,
          },
          { merge: true }
        );
        return { skipped: false, sentCount: 0, errors: [msg] };
      }

      const updatedSentKeys = { ...ctx.sentKeys };
      const updatedLogs = [...ctx.recentLogs];

      for (const entry of dueItems) {
        try {
          const subject = `[Reminder -${ctx.config.daysBeforeTarget}d · Target ${formatYmdReadable(entry.targetDate)}] ${entry.item.title} · ${entry.batchName}`;
          const html = buildChecklistReminderEmailHtml({
            batchName: entry.batchName,
            phase: entry.phase,
            item: entry.item,
            targetDate: entry.targetDate,
            reminderDate: entry.reminderDate,
            daysBeforeTarget: ctx.config.daysBeforeTarget,
            startDate: entry.startDate,
            endDate: entry.endDate,
          });

          await senderData.transporter.sendMail({
            from: `"${senderData.fromName}" <${senderData.fromEmail}>`,
            to: ctx.config.recipientEmail,
            cc: ctx.config.ccEmail || undefined,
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
            recipient: ctx.config.recipientEmail,
            sentAt: new Date().toISOString(),
            triggerType: triggerType === "manual" ? "manual" : "auto",
          };

          updatedSentKeys[entry.key] = sentRecord;
          updatedLogs.unshift(sentRecord);
          sentCount += 1;

          await appendServerActivityLog({
            action: "Sent checklist reminder email",
            summary: `Sent -${ctx.config.daysBeforeTarget}d reminder to ${ctx.config.recipientEmail} for "${entry.item.title}" (${entry.batchName}, Target: ${formatYmdReadable(entry.targetDate)})`,
            targetId: entry.batchId,
            targetLabel: entry.batchName,
            details: {
              phase: entry.phase,
              itemId: entry.item.id,
              targetDate: entry.targetDate,
              recipient: ctx.config.recipientEmail,
            },
          });

          await new Promise((r) => setTimeout(r, 250));
        } catch (sendErr: any) {
          errors.push(
            `${entry.batchName} / ${entry.item.title}: ${sendErr?.message || "Send failed"}`
          );
        }
      }

      const summaryText = `Sent ${sentCount} reminder email(s) to ${ctx.config.recipientEmail} (${ctx.todayIst} IST, via ${triggerType})${
        errors.length ? ` · ${errors.length} failed` : ""
      }.`;

      await setDoc(
        doc(fbDb, "settings", "journeyReminders"),
        {
          config: ctx.config,
          sentKeys: updatedSentKeys,
          recentLogs: updatedLogs.slice(0, 100),
          lastRunAt: new Date().toISOString(),
          lastRunSummary: summaryText,
        },
        { merge: true }
      );

      return { skipped: false, sentCount, errors, summary: summaryText };
    } catch (err: any) {
      console.error("Journey reminder sweep error:", err);
      return { skipped: false, sentCount, errors: [err?.message || "Reminder sweep failed"] };
    } finally {
      isReminderSweepRunning = false;
    }
  }

  app.get("/api/journey-reminders/status", async (req: Request, res: Response) => {
    try {
      const ctx = await loadJourneyReminderContext();
      const rank: Record<string, number> = { due_now: 0, scheduled: 1, sent: 2 };
      const sortedUpcoming = [...ctx.scheduleItems]
        .filter((item) => item.status === "due_now" || item.status === "scheduled" || item.status === "sent")
        .sort(
          (a, b) =>
            (rank[a.status] ?? 9) - (rank[b.status] ?? 9) ||
            a.reminderDate.localeCompare(b.reminderDate)
        );

      res.json({
        config: ctx.config,
        todayIst: ctx.todayIst,
        lastRunAt: ctx.lastRunAt,
        lastRunSummary: ctx.lastRunSummary,
        sentKeys: ctx.sentKeys,
        recentLogs: ctx.recentLogs.slice(0, 50),
        counts: {
          dueNow: ctx.scheduleItems.filter((i) => i.status === "due_now").length,
          scheduled: ctx.scheduleItems.filter((i) => i.status === "scheduled").length,
          sent: ctx.scheduleItems.filter((i) => i.status === "sent").length,
          completed: ctx.scheduleItems.filter((i) => i.status === "completed").length,
        },
        upcomingQueue: sortedUpcoming.slice(0, 120).map((u) => ({
          key: u.key,
          batchId: u.batchId,
          batchName: u.batchName,
          phase: u.phase,
          itemId: u.item.id,
          itemTitle: u.item.title,
          dayReference: u.item.dayReference || "",
          targetDate: u.targetDate,
          reminderDate: u.reminderDate,
          status: u.status,
          sentAt: u.sentRecord?.sentAt || null,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load reminder status." });
    }
  });

  app.post("/api/journey-reminders/config", async (req: Request, res: Response) => {
    const fbDb = deps.getDb();
    if (!fbDb) return res.status(500).json({ error: "Firebase not initialized." });
    try {
      const nextConfig = sanitizeReminderConfig(req.body || {});
      await setDoc(
        doc(fbDb, "settings", "journeyReminders"),
        { config: nextConfig, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      res.json({ success: true, config: nextConfig });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to save reminder configuration." });
    }
  });

  // Supports BOTH GET (Vercel Cron Jobs / external schedulers) and POST (Portal UI "Run Check Now")
  const handleRunRoute = async (req: Request, res: Response) => {
    const cronSecret = process.env.CRON_SECRET;
    if (req.method === "GET" && cronSecret) {
      const authHeader = req.headers.authorization || "";
      if (authHeader !== `Bearer ${cronSecret}`) {
        return res.status(401).json({ error: "Unauthorized cron invocation." });
      }
    }
    try {
      const triggerType = req.method === "GET" ? "cron" : "manual";
      const result = await runDueJourneyReminders(triggerType);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to run reminder sweep." });
    }
  };

  app.get("/api/journey-reminders/run", handleRunRoute);
  app.post("/api/journey-reminders/run", handleRunRoute);

  app.post("/api/journey-reminders/send-item", async (req: Request, res: Response) => {
    const fbDb = deps.getDb();
    const { batchId, phase, itemId, isTest, recipientOverride } = req.body || {};
    if (!batchId || !phase || !itemId) {
      return res.status(400).json({ error: "batchId, phase, and itemId are required." });
    }
    try {
      const ctx = await loadJourneyReminderContext();
      const targetBatch = ctx.resolvedBatches.find((b) => b.batchId === String(batchId));
      if (!targetBatch) {
        return res.status(404).json({ error: `Batch ${batchId} not found.` });
      }
      const list =
        phase === "pre"
          ? targetBatch.preChecklist
          : phase === "during"
          ? targetBatch.duringChecklist
          : phase === "post"
          ? targetBatch.postChecklist
          : targetBatch.mentoringChecklist;
      const item = list.find((i) => i.id === String(itemId));
      if (!item) {
        return res.status(404).json({ error: `Checklist item ${itemId} not found.` });
      }

      const targetDate =
        resolveItemTargetYmd(
          phase as JourneyPhase,
          item,
          targetBatch.startDate,
          targetBatch.endDate
        ) || ctx.todayIst;
      const reminderDate =
        resolveItemReminderYmd(targetDate, ctx.config.daysBeforeTarget) || targetDate;

      const senderData = await deps.getTransporterForSender(ctx.config.senderId || "gaurav");
      if (!senderData.transporter) {
        return res
          .status(500)
          .json({ error: senderData.error || "Email transporter not configured." });
      }

      const toEmail =
        typeof recipientOverride === "string" && recipientOverride.includes("@")
          ? recipientOverride.trim()
          : ctx.config.recipientEmail;

      const prefix = isTest ? "[TEST] " : "";
      const subject = `${prefix}[Reminder -${ctx.config.daysBeforeTarget}d · Target ${formatYmdReadable(targetDate)}] ${item.title} · ${targetBatch.batchName}`;
      const html = buildChecklistReminderEmailHtml({
        batchName: targetBatch.batchName,
        phase: phase as JourneyPhase,
        item,
        targetDate,
        reminderDate,
        daysBeforeTarget: ctx.config.daysBeforeTarget,
        startDate: targetBatch.startDate,
        endDate: targetBatch.endDate,
        isTest: Boolean(isTest),
      });

      await senderData.transporter.sendMail({
        from: `"${senderData.fromName}" <${senderData.fromEmail}>`,
        to: toEmail,
        cc: ctx.config.ccEmail || undefined,
        subject,
        html,
      });

      const key = buildReminderKey(targetBatch.batchId, phase as JourneyPhase, item.id, targetDate);
      const sentRecord: SentReminderRecord = {
        key,
        batchId: targetBatch.batchId,
        batchName: targetBatch.batchName,
        phase: phase as JourneyPhase,
        itemId: item.id,
        itemTitle: item.title,
        targetDate,
        reminderDate,
        recipient: toEmail,
        sentAt: new Date().toISOString(),
        triggerType: isTest ? "test" : "manual",
      };

      const nextSentKeys = isTest ? ctx.sentKeys : { ...ctx.sentKeys, [key]: sentRecord };
      const nextLogs = [sentRecord, ...ctx.recentLogs].slice(0, 100);

      if (fbDb) {
        await setDoc(
          doc(fbDb, "settings", "journeyReminders"),
          {
            config: ctx.config,
            sentKeys: nextSentKeys,
            recentLogs: nextLogs,
            lastRunAt: new Date().toISOString(),
            lastRunSummary: `${isTest ? "Test reminder" : "Manual reminder"} sent to ${toEmail} for "${item.title}" (${targetBatch.batchName}).`,
          },
          { merge: true }
        );
      }

      await appendServerActivityLog({
        action: isTest ? "Sent test checklist reminder" : "Sent manual checklist reminder",
        summary: `Sent ${isTest ? "test " : ""}reminder to ${toEmail} for "${item.title}" (${targetBatch.batchName}, Target: ${formatYmdReadable(targetDate)})`,
        targetId: targetBatch.batchId,
        targetLabel: targetBatch.batchName,
      });

      res.json({ success: true, sentRecord, message: `Reminder sent to ${toEmail}!` });
    } catch (err: any) {
      console.error("Send item reminder error:", err);
      res.status(500).json({ error: err?.message || "Failed to send reminder email." });
    }
  });

  return { runDueJourneyReminders };
}

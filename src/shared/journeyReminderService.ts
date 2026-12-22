import type { Express, Request, Response } from "express";
import { doc, setDoc } from "firebase/firestore";
import {
  buildReminderKey,
  formatYmdReadable,
  JourneyPhase,
  resolveItemReminderYmd,
  resolveItemTargetYmd,
  SentReminderRecord,
} from "./journeySchedule";
import { sendMailWithFallback } from "./emailTransport";
import {
  appendReminderActivityLog,
  buildChecklistReminderEmailHtml,
  finalizeReminderKeyTx,
  loadJourneyReminderContext,
  runJourneyReminderSweep,
  sanitizeReminderConfig,
} from "./journeyReminderCore";

function isAuthorizedCronGet(req: Request): boolean {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  if (cronSecret) {
    const authHeader = String(req.headers.authorization || "");
    const headerSecret = String(req.headers["x-cron-secret"] || "");
    return authHeader === `Bearer ${cronSecret}` || headerSecret === cronSecret;
  }

  // If CRON_SECRET is unset, deny anonymous public web traffic and only allow
  // Vercel internal cron header or localhost loopback in non-Vercel local runs.
  if (req.headers["x-vercel-cron"]) return true;
  if (!process.env.VERCEL) {
    const ip = String(req.ip || req.socket?.remoteAddress || "");
    return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
  }
  return false;
}

export function registerJourneyReminderService(
  app: Express,
  deps: {
    getDb: () => any;
  }
) {
  let isLocalSweepRunning = false;

  async function runDueJourneyReminders(
    triggerType: "auto" | "manual" | "cron" = "auto"
  ) {
    const fbDb = deps.getDb();
    if (!fbDb) {
      return {
        skipped: true,
        reason: "Firebase not initialized",
        sentCount: 0,
        errors: [] as string[],
      };
    }
    if (isLocalSweepRunning) {
      return {
        skipped: true,
        reason: "Reminder sweep already running",
        sentCount: 0,
        errors: [] as string[],
      };
    }
    isLocalSweepRunning = true;
    try {
      return await runJourneyReminderSweep(fbDb, { triggerType });
    } catch (err: any) {
      console.error("Journey reminder sweep error:", err);
      return {
        skipped: false,
        sentCount: 0,
        errors: [err?.message || "Reminder sweep failed"],
      };
    } finally {
      isLocalSweepRunning = false;
    }
  }

  app.get("/api/journey-reminders/status", async (_req: Request, res: Response) => {
    try {
      const fbDb = deps.getDb();
      const ctx = await loadJourneyReminderContext(fbDb);
      const rank: Record<string, number> = { due_now: 0, scheduled: 1, sent: 2 };
      const sortedUpcoming = [...ctx.scheduleItems]
        .filter(
          (item) =>
            item.status === "due_now" ||
            item.status === "scheduled" ||
            item.status === "sent"
        )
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
        lastErrorAt: ctx.lastErrorAt,
        lastErrorMessage: ctx.lastErrorMessage,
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

  const handleRunRoute = async (req: Request, res: Response) => {
    if (req.method === "GET" && !isAuthorizedCronGet(req)) {
      return res.status(401).json({
        error:
          "Unauthorized cron invocation. Set CRON_SECRET and pass Authorization: Bearer <CRON_SECRET>.",
      });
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
      const ctx = await loadJourneyReminderContext(fbDb);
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

      const sendRes = await sendMailWithFallback(fbDb, {
        senderId: ctx.config.senderId || "gaurav",
        to: toEmail,
        cc: ctx.config.ccEmail || undefined,
        subject,
        html,
        allowFallback: true,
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

      const summaryOverride = `${isTest ? "Test reminder" : "Manual reminder"} sent to ${toEmail} for "${item.title}" (${targetBatch.batchName})${sendRes.usedFallback ? ` via ${sendRes.deliveredVia}` : ""}.`;
      if (!isTest) {
        await finalizeReminderKeyTx(fbDb, sentRecord, ctx.todayIst, summaryOverride);
      } else if (fbDb) {
        await setDoc(
          doc(fbDb, "settings", "journeyReminders"),
          {
            lastRunAt: new Date().toISOString(),
            lastRunSummary: summaryOverride,
          },
          { merge: true }
        );
      }

      await appendReminderActivityLog(fbDb, {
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

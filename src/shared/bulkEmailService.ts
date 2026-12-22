import type { Express, Request, Response } from "express";
import { doc, getDoc, runTransaction, setDoc } from "firebase/firestore";
import {
  EmailAttachmentInput,
  isGmailAuthError,
  sendMailWithFallback,
} from "./emailTransport";

export interface BulkEmailRecipientInput {
  to: string;
  name?: string;
  batch?: string;
  cc?: string;
  subject: string;
  html: string;
  attachments?: EmailAttachmentInput[];
}

export interface BulkEmailRecipientResult {
  name: string;
  email: string;
  batch?: string;
  status: "delivered" | "failed";
  error?: string;
  latencyMs: number;
  deliveredVia?: string;
}

export interface BulkEmailJobState {
  jobId: string;
  label: string;
  actor: string;
  area: "resources" | "journey" | "participants" | "email";
  status: "running" | "completed" | "halted_auth_error";
  total: number;
  processed: number;
  delivered: number;
  failed: number;
  currentEmail?: string;
  startedAt: string;
  finishedAt?: string;
  lastError?: string;
  results: BulkEmailRecipientResult[];
  logs: Array<{
    type: "info" | "sending" | "success" | "error" | "report";
    message: string;
    timestamp: string;
    participantName?: string;
    email?: string;
    batch?: string;
    latencyMs?: number;
    errorReason?: string;
  }>;
}

const BULK_JOBS_DOC_NAME = "bulkEmailJobs";
const inMemoryJobs = new Map<string, BulkEmailJobState>();

async function persistBulkJobState(fbDb: any, job: BulkEmailJobState) {
  inMemoryJobs.set(job.jobId, job);
  if (!fbDb) return;
  try {
    const jobDocRef = doc(fbDb, "settings", BULK_JOBS_DOC_NAME);
    await runTransaction(fbDb, async (tx) => {
      const snap = await tx.get(jobDocRef);
      const existing: Record<string, BulkEmailJobState> =
        snap.exists() && snap.data()?.jobs && typeof snap.data().jobs === "object"
          ? { ...snap.data().jobs }
          : {};
      existing[job.jobId] = job;
      // Keep only the 8 most recent jobs so settings/bulkEmailJobs stays well below 1 MiB
      const sorted = Object.values(existing)
        .sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || ""))
        .slice(0, 8);
      const compactMap: Record<string, BulkEmailJobState> = {};
      sorted.forEach((j) => {
        compactMap[j.jobId] = j;
      });
      tx.set(
        jobDocRef,
        { jobs: compactMap, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    });
  } catch (e) {
    console.warn("Could not persist bulk email job state:", e);
  }
}

async function appendBulkActivityLog(fbDb: any, job: BulkEmailJobState) {
  if (!fbDb) return;
  try {
    const logDocRef = doc(fbDb, "settings", "activityLogs");
    await runTransaction(fbDb, async (tx) => {
      const snap = await tx.get(logDocRef);
      const existing =
        snap.exists() && Array.isArray(snap.data()?.entries) ? snap.data().entries : [];
      const newEntry = {
        id: `bulk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        actor: job.actor || "system",
        actorRole:
          job.actor === "admin" || job.actor === "marketing@xmonks.com"
            ? "admin"
            : "client_partner",
        area: job.area,
        action: `Server bulk email: ${job.label}`,
        summary: `Dispatched "${job.label}" to ${job.total} recipient(s): ${job.delivered} delivered, ${job.failed} failed`,
        targetId: job.jobId,
        targetLabel: job.label,
        details: {
          delivered: job.delivered,
          failed: job.failed,
          total: job.total,
        },
      };
      tx.set(
        logDocRef,
        { entries: [newEntry, ...existing].slice(0, 400), updatedAt: new Date().toISOString() },
        { merge: true }
      );
    });
  } catch (e) {
    console.warn("Could not write bulk dispatch activity log:", e);
  }
}

export function registerBulkEmailRoutes(
  app: Express,
  deps: { getDb: () => any }
) {
  /**
   * Executes a bulk email batch on the server in one resilient request so closing
   * the browser tab or throttling background JS timers will never abort mid-batch.
   */
  app.post("/api/email/bulk-send", async (req: Request, res: Response) => {
    const fbDb = deps.getDb();
    const {
      jobId: clientJobId,
      senderId,
      cc,
      sharedAttachments,
      emails,
      label = "Bulk Email Dispatch",
      actor = "admin",
      area = "resources",
    } = req.body || {};

    if (!Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ error: "At least one recipient email is required." });
    }

    const jobId =
      typeof clientJobId === "string" && clientJobId.trim()
        ? clientJobId.trim()
        : `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const job: BulkEmailJobState = {
      jobId,
      label: String(label),
      actor: String(actor),
      area: area === "journey" || area === "participants" || area === "email" ? area : "resources",
      status: "running",
      total: emails.length,
      processed: 0,
      delivered: 0,
      failed: 0,
      startedAt: new Date().toISOString(),
      results: [],
      logs: [
        {
          type: "info",
          timestamp: new Date().toISOString(),
          message: `🚀 [SERVER QUEUE] Starting "${label}" for ${emails.length} recipient(s) via ${senderId === "saurav" ? "Saurav Tiwari" : "Gaurav Arora"}...`,
        },
      ],
    };

    await persistBulkJobState(fbDb, job);

    for (let i = 0; i < emails.length; i++) {
      const item = emails[i] as BulkEmailRecipientInput;
      const recipientEmail = String(item?.to || "").trim();
      const recipientName = String(item?.name || recipientEmail || "Participant").trim();
      const batch = item?.batch ? String(item.batch) : undefined;
      job.currentEmail = recipientEmail;

      if (!recipientEmail || !recipientEmail.includes("@")) {
        job.failed += 1;
        job.processed += 1;
        job.results.push({
          name: recipientName,
          email: recipientEmail || "N/A",
          batch,
          status: "failed",
          error: "Missing or invalid email address",
          latencyMs: 0,
        });
        job.logs.push({
          type: "error",
          timestamp: new Date().toISOString(),
          participantName: recipientName,
          email: recipientEmail || "N/A",
          batch,
          message: `❌ [${i + 1}/${emails.length}] Skipped ${recipientName}: invalid email`,
        });
        continue;
      }

      const t0 = Date.now();
      try {
        const sendRes = await sendMailWithFallback(fbDb, {
          senderId,
          to: recipientEmail,
          cc: item.cc || cc || undefined,
          subject: String(item.subject || ""),
          html: String(item.html || ""),
          attachments: item.attachments || (Array.isArray(sharedAttachments) ? sharedAttachments : undefined),
          allowFallback: true,
        });

        const latencyMs = Date.now() - t0;
        job.delivered += 1;
        job.processed += 1;
        job.results.push({
          name: recipientName,
          email: recipientEmail,
          batch,
          status: "delivered",
          latencyMs,
          deliveredVia: sendRes.deliveredVia,
        });
        job.logs.push({
          type: "success",
          timestamp: new Date().toISOString(),
          participantName: recipientName,
          email: recipientEmail,
          batch,
          latencyMs,
          message: `✅ [${i + 1}/${emails.length}] DELIVERED to ${recipientEmail} in ${latencyMs}ms${sendRes.usedFallback ? ` (fallback: ${sendRes.deliveredVia})` : ""}`,
        });
      } catch (err: any) {
        const latencyMs = Date.now() - t0;
        const errMsg = err?.message || "Server email dispatch error";
        job.failed += 1;
        job.processed += 1;
        job.lastError = errMsg;
        job.results.push({
          name: recipientName,
          email: recipientEmail,
          batch,
          status: "failed",
          error: errMsg,
          latencyMs,
        });
        job.logs.push({
          type: "error",
          timestamp: new Date().toISOString(),
          participantName: recipientName,
          email: recipientEmail,
          batch,
          latencyMs,
          errorReason: errMsg,
          message: `❌ [${i + 1}/${emails.length}] FAILED for ${recipientEmail} (${latencyMs}ms) — ${errMsg}`,
        });

        if (isGmailAuthError(err)) {
          job.status = "halted_auth_error";
          job.logs.push({
            type: "error",
            timestamp: new Date().toISOString(),
            message: `🛑 [HALTED] All configured mail senders rejected credentials (535). Halted remaining ${emails.length - (i + 1)} recipient(s).`,
          });
          for (let j = i + 1; j < emails.length; j++) {
            const rem = emails[j] as BulkEmailRecipientInput;
            const remEmail = String(rem?.to || "N/A");
            const remName = String(rem?.name || remEmail || "Participant");
            job.failed += 1;
            job.processed += 1;
            job.results.push({
              name: remName,
              email: remEmail,
              batch: rem?.batch ? String(rem.batch) : undefined,
              status: "failed",
              error: `Cancelled: ${errMsg}`,
              latencyMs: 0,
            });
          }
          break;
        }
      }

      // Persist snapshot every 3 items so open UI tabs see real-time progress
      if ((i + 1) % 3 === 0 || i === emails.length - 1) {
        await persistBulkJobState(fbDb, job);
      }

      await new Promise((r) => setTimeout(r, 120));
    }

    if (job.status === "running") {
      job.status = "completed";
    }
    job.finishedAt = new Date().toISOString();
    job.currentEmail = undefined;
    job.logs.push({
      type: "report",
      timestamp: job.finishedAt,
      message: `📊 [SERVER DISPATCH SUMMARY] Total: ${job.total} | Delivered: ${job.delivered} | Failed: ${job.failed}`,
    });

    await persistBulkJobState(fbDb, job);
    await appendBulkActivityLog(fbDb, job);

    return res.status(job.status === "halted_auth_error" && job.delivered === 0 ? 500 : 200).json({
      success: job.delivered > 0 || job.failed === 0,
      job,
    });
  });

  app.get("/api/email/bulk-status/:jobId", async (req: Request, res: Response) => {
    const { jobId } = req.params;
    const cached = inMemoryJobs.get(jobId);
    if (cached) {
      return res.json({ job: cached });
    }
    const fbDb = deps.getDb();
    if (fbDb) {
      try {
        const snap = await getDoc(doc(fbDb, "settings", BULK_JOBS_DOC_NAME));
        const jobs = snap.exists() ? snap.data()?.jobs : undefined;
        if (jobs && jobs[jobId]) {
          return res.json({ job: jobs[jobId] });
        }
      } catch {
        // ignore read failure
      }
    }
    return res.status(404).json({ error: "Bulk email job not found." });
  });
}

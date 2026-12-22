// src/shared/authService.ts
import crypto from "crypto";
var SESSION_COOKIE_NAME = "erickson_session";
var SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var PORTAL_USERS = {
  admin: {
    username: "admin",
    passwordHash: "47d0681f9998c17fcbaa3997b9253e3a34a9032fa3878ca50c0a98c1d34298ae",
    isAdmin: true,
    isGlobalUser: true
  },
  "marketing@xmonks.com": {
    username: "marketing@xmonks.com",
    passwordHash: "55dcc4a70d4cc3ffbc868c67bcd9d3f9dbfd1fad9357b85ee1cf861ccb25cd1b",
    isAdmin: true,
    isGlobalUser: true
  },
  Aakib: {
    username: "Aakib",
    passwordHash: "acec002198064e62c527bff85a7119b014c47aac774e04573bf2e66653eaf4d9",
    isAdmin: false,
    isGlobalUser: false
  },
  Saurav: {
    username: "Saurav",
    passwordHash: "59f2a83bb24c78ac2f2e899f3e72658c7da07f2f1820c633cb9e5bba7624a13e",
    isAdmin: false,
    isGlobalUser: false
  },
  Rejna: {
    username: "Rejna",
    passwordHash: "199d60f7488af0e92c5755ec8b306fd5130e804bd66c1adac2ca21b648e00d3b",
    isAdmin: false,
    isGlobalUser: false
  },
  Preeti: {
    username: "Preeti",
    passwordHash: "402e4add32da4ec7d97ec8dc3f4515c951d807603b1c6378749ca16a851b9947",
    isAdmin: false,
    isGlobalUser: false
  },
  Sheena: {
    username: "Sheena",
    passwordHash: "78bcab913eac529810d6b8528d302217f9538de0c2cff366da0ea674f450d423",
    isAdmin: false,
    isGlobalUser: true
  },
  sheena: {
    username: "sheena",
    passwordHash: "32ffd79965341d59533aafdccaadb7fce103688faaf2d52c51b3e3e191a53406",
    isAdmin: false,
    isGlobalUser: true,
    allowedViews: ["participants", "journey", "mentoring"]
  },
  savneet: {
    username: "savneet",
    passwordHash: "96e869d893d8b40d327c869e5d08c9d80dd96b24c5a666ee3cf4378bfafee2c7",
    isAdmin: false,
    isGlobalUser: true,
    allowedViews: ["participants", "journey", "mentoring"]
  },
  Vikram: {
    username: "Vikram",
    passwordHash: "465af8a5f6e70747588a226d134b9b766612428ab3211b49ab3c1b55de76810e",
    isAdmin: false,
    isGlobalUser: true
  }
};
function getSigningKey() {
  const rawSecret = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16 ? process.env.SESSION_SECRET : process.env.AUTH_HMAC_SECRET || process.env.ZOHO_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || "erickson_portal_hmac_fallback_key_v1";
  return crypto.createHash("sha256").update(`erickson_hmac:${rawSecret.trim()}`).digest("hex");
}
function hashPassword(username, password) {
  return crypto.createHash("sha256").update(`erickson_portal_v1:${username}:${password}`).digest("hex");
}
function verifyPasswordHash(username, password, expectedHex) {
  const actualBuf = Buffer.from(hashPassword(username, password), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}
function signSessionToken(user) {
  const now = Date.now();
  const payload = {
    user: user.username,
    isAdmin: user.isAdmin,
    isGlobalUser: user.isGlobalUser,
    ...user.allowedViews ? { allowedViews: user.allowedViews } : {},
    iat: now,
    exp: now + SESSION_TTL_MS
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSigningKey()).update(payloadB64).digest("base64url");
  return `${payloadB64}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  const expectedSig = crypto.createHmac("sha256", getSigningKey()).update(payloadB64).digest("base64url");
  const sigBuf = Buffer.from(sigB64, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!parsed?.user || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    const account = PORTAL_USERS[parsed.user];
    if (!account) return null;
    return {
      user: account.username,
      isAdmin: account.isAdmin,
      isGlobalUser: account.isGlobalUser,
      ...account.allowedViews ? { allowedViews: account.allowedViews } : {},
      iat: parsed.iat,
      exp: parsed.exp
    };
  } catch {
    return null;
  }
}
function parseCookies(req) {
  const header = req.headers.cookie;
  if (!header) return {};
  const map = {};
  header.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx <= 0) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        map[k] = decodeURIComponent(v);
      } catch {
        map[k] = v;
      }
    }
  });
  return map;
}
function getSessionFromRequest(req) {
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) {
    const fromCookie = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
    if (fromCookie) return fromCookie;
  }
  const authHeader = String(req.headers.authorization || "");
  if (authHeader.startsWith("Bearer ")) {
    const fromBearer = verifySessionToken(authHeader.slice(7).trim());
    if (fromBearer) return fromBearer;
  }
  return null;
}
var ADMIN_ONLY_API_PREFIXES = [
  "/email/status",
  "/email/save-config",
  "/email/test-connection",
  "/email/send-test",
  "/ai/status",
  "/ai/save-key",
  "/ai/test-key",
  "/zoho/status",
  "/zoho/test-connection",
  "/zoho/exchange-code",
  "/journey-reminders/config"
];
function registerAuthAndSecurityMiddleware(app) {
  app.post("/api/auth/login", (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const user = PORTAL_USERS[username];
    if (!user || !verifyPasswordHash(username, password, user.passwordHash)) {
      return res.status(401).json({ error: "Invalid username or password." });
    }
    const token = signSessionToken(user);
    const isHttps = req.secure || String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: SESSION_TTL_MS
    });
    return res.json({
      authenticated: true,
      user: user.username,
      isAdmin: user.isAdmin,
      isGlobalUser: user.isGlobalUser,
      ...user.allowedViews ? { allowedViews: user.allowedViews } : {}
    });
  });
  app.post("/api/auth/logout", (req, res) => {
    const isHttps = req.secure || String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/"
    });
    return res.json({ success: true });
  });
  app.get("/api/auth/session", (req, res) => {
    const session = getSessionFromRequest(req);
    if (!session) {
      return res.json({ authenticated: false });
    }
    return res.json({
      authenticated: true,
      user: session.user,
      isAdmin: session.isAdmin,
      isGlobalUser: session.isGlobalUser,
      ...session.allowedViews ? { allowedViews: session.allowedViews } : {}
    });
  });
  app.use("/api", (req, res, next) => {
    const reqPath = req.path || "/";
    if (reqPath.startsWith("/auth/")) return next();
    if (reqPath === "/journey-reminders/run" && req.method === "GET") return next();
    if (reqPath.startsWith("/schedules/")) return next();
    const session = getSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({
        error: "Authentication required. Please sign in to the Erickson Portal."
      });
    }
    req.portalSession = session;
    const requiresAdmin = ADMIN_ONLY_API_PREFIXES.some((prefix) => reqPath.startsWith(prefix));
    if (requiresAdmin && !session.isAdmin) {
      return res.status(403).json({
        error: "Forbidden: Administrator privileges are required for this action."
      });
    }
    return next();
  });
}
var ALLOWED_ZOHO_ACCOUNTS_DOMAINS = /* @__PURE__ */ new Set([
  "accounts.zoho.com",
  "accounts.zoho.in",
  "accounts.zoho.eu",
  "accounts.zoho.com.au",
  "accounts.zoho.jp",
  "accounts.zoho.ca",
  "accounts.zohocloud.ca",
  "accounts.zoho.sa",
  "accounts.zoho.com.cn"
]);
var ALLOWED_ZOHO_API_DOMAINS = /* @__PURE__ */ new Set([
  "www.zohoapis.com",
  "www.zohoapis.in",
  "www.zohoapis.eu",
  "www.zohoapis.com.au",
  "www.zohoapis.jp",
  "www.zohoapis.ca",
  "www.zohoapis.sa",
  "www.zohoapis.com.cn"
]);
function sanitizeZohoAccountsDomain(raw, fallback) {
  const clean = (raw || "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  if (!clean) return fallback;
  if (!ALLOWED_ZOHO_ACCOUNTS_DOMAINS.has(clean)) {
    throw new Error(`Invalid Zoho accounts domain "${clean}". Only official Zoho accounts domains are permitted.`);
  }
  return clean;
}
function sanitizeZohoApiDomain(raw, fallback) {
  const clean = (raw || "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  if (!clean) return fallback;
  if (!ALLOWED_ZOHO_API_DOMAINS.has(clean)) {
    throw new Error(`Invalid Zoho API domain "${clean}". Only official Zoho API domains are permitted.`);
  }
  return clean;
}

// src/shared/emailTransport.ts
import nodemailer from "nodemailer";
import { Resend } from "resend";
import { doc, getDoc } from "firebase/firestore";
var cachedConfig = null;
function invalidateEmailConfigCache() {
  cachedConfig = null;
}
function resolvePortalPublicUrl() {
  const candidates = [
    process.env.PORTAL_PUBLIC_URL,
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : ""
  ];
  for (const raw of candidates) {
    const val = (raw || "").trim().replace(/\/$/, "");
    if (!val) continue;
    if (process.env.VERCEL && (val.includes("localhost") || val.includes("ais-dev-"))) {
      continue;
    }
    return val;
  }
  return process.env.VERCEL || process.env.NODE_ENV === "production" ? "https://erickson-portal.vercel.app" : "http://localhost:3000";
}
async function getEmailSendersConfig(fbDb) {
  if (cachedConfig && Date.now() - cachedConfig.lastFetched < 15e3) {
    return cachedConfig.data;
  }
  let s1User = (process.env.GMAIL_USER || "marketing@xmonks.com").trim();
  let s1Pass = (process.env.GMAIL_APP_PASSWORD || "").trim();
  let s1Name = "Gaurav Arora";
  let s1Title = "Inspirer";
  let s2User = (process.env.SENDER2_USER || "saurav@erickson.co.in").trim();
  if (!s2User.includes("@")) s2User = "saurav@erickson.co.in";
  let s2Pass = (process.env.SENDER2_APP_PASSWORD || "").trim();
  let s2Name = "Saurav Tiwari";
  let s2Title = "Erickson Coaching India";
  let resendApiKey = (process.env.RESEND_API_KEY || "").trim();
  let resendFromEmail = (process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev").trim();
  if (fbDb) {
    try {
      const docRef = doc(fbDb, "settings", "emailConfig");
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const d = docSnap.data();
        if (d.sender1User && typeof d.sender1User === "string") s1User = d.sender1User.trim();
        if (d.sender1Password && typeof d.sender1Password === "string") {
          s1Pass = d.sender1Password.trim().replace(/\s+/g, "");
        }
        if (d.sender1Name && typeof d.sender1Name === "string") s1Name = d.sender1Name.trim();
        if (d.sender1Title && typeof d.sender1Title === "string") s1Title = d.sender1Title.trim();
        if (d.sender2User && typeof d.sender2User === "string") s2User = d.sender2User.trim();
        if (d.sender2Password && typeof d.sender2Password === "string") {
          s2Pass = d.sender2Password.trim().replace(/\s+/g, "");
        }
        if (d.sender2Name && typeof d.sender2Name === "string") s2Name = d.sender2Name.trim();
        if (d.sender2Title && typeof d.sender2Title === "string") s2Title = d.sender2Title.trim();
        if (d.resendApiKey && typeof d.resendApiKey === "string") {
          resendApiKey = d.resendApiKey.trim();
        }
        if (d.resendFromEmail && typeof d.resendFromEmail === "string") {
          resendFromEmail = d.resendFromEmail.trim();
        }
      }
    } catch (e) {
      console.warn("Could not read settings/emailConfig:", e);
    }
  }
  const data = {
    sender1: { user: s1User, pass: s1Pass.replace(/\s+/g, ""), name: s1Name, title: s1Title },
    sender2: { user: s2User, pass: s2Pass.replace(/\s+/g, ""), name: s2Name, title: s2Title },
    resendApiKey,
    resendFromEmail
  };
  cachedConfig = { data, lastFetched: Date.now() };
  return data;
}
function buildTransporterResult(sender) {
  const cleanPass = (sender.pass || "").replace(/\s+/g, "");
  if (!sender.user || !cleanPass) {
    return {
      transporter: null,
      fromEmail: sender.user,
      fromName: sender.name,
      signName: sender.name,
      signTitle: sender.title,
      error: `Gmail App Password is not configured for ${sender.name} (${sender.user || "no email"}). Please set it in Developer Settings > Email Senders.`
    };
  }
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: sender.user.trim(),
      pass: cleanPass
    }
  });
  return {
    transporter,
    fromEmail: sender.user,
    fromName: sender.name,
    signName: sender.name,
    signTitle: sender.title,
    error: null
  };
}
async function getTransporterForSender(fbDb, senderId) {
  const config = await getEmailSendersConfig(fbDb);
  const isSaurav = senderId === "saurav";
  return buildTransporterResult(isSaurav ? config.sender2 : config.sender1);
}
function isGmailAuthError(err) {
  if (!err) return false;
  const msg = String(err.message || "");
  return err.code === "EAUTH" || err.responseCode === 535 || msg.includes("535") || msg.includes("Authentication Failed");
}
async function sendMailWithFallback(fbDb, opts) {
  const config = await getEmailSendersConfig(fbDb);
  const allowFallback = opts.allowFallback !== false;
  const primaryKey = opts.senderId === "saurav" ? "sender2" : "sender1";
  const secondaryKey = primaryKey === "sender1" ? "sender2" : "sender1";
  const order = allowFallback ? [primaryKey, secondaryKey] : [primaryKey];
  const formattedAttachments = Array.isArray(opts.attachments) ? opts.attachments.filter((att) => att && att.filename && att.content).map((att) => ({
    filename: String(att.filename),
    content: String(att.content),
    encoding: att.encoding === "base64" ? "base64" : void 0,
    contentType: att.contentType ? String(att.contentType) : void 0
  })) : void 0;
  const failureReasons = [];
  for (let idx = 0; idx < order.length; idx++) {
    const key = order[idx];
    const sender = config[key];
    const tr = buildTransporterResult(sender);
    if (!tr.transporter) {
      failureReasons.push(`${sender.name}: ${tr.error || "Not configured"}`);
      continue;
    }
    try {
      await tr.transporter.sendMail({
        from: `"${tr.fromName}" <${tr.fromEmail}>`,
        to: opts.to,
        cc: opts.cc || void 0,
        subject: opts.subject,
        html: opts.html,
        ...formattedAttachments && formattedAttachments.length > 0 ? { attachments: formattedAttachments } : {}
      });
      return {
        deliveredVia: key === "sender1" ? "gmail-sender1" : "gmail-sender2",
        fromEmail: tr.fromEmail,
        fromName: tr.fromName,
        signName: tr.signName,
        signTitle: tr.signTitle,
        usedFallback: idx > 0,
        ...idx > 0 ? { fallbackReason: failureReasons.join("; ") } : {}
      };
    } catch (err) {
      const msg = isGmailAuthError(err) ? `Gmail Authentication Failed (535 Bad Credentials) for ${tr.fromEmail}` : err?.message || "Gmail SMTP failed";
      failureReasons.push(`${sender.name}: ${msg}`);
    }
  }
  if (allowFallback && config.resendApiKey) {
    try {
      const resend = new Resend(config.resendApiKey);
      const primarySender = config[primaryKey];
      const fromAddr = config.resendFromEmail.includes("<") ? config.resendFromEmail : `${primarySender.name} <${config.resendFromEmail}>`;
      const resendAttachments = formattedAttachments?.map((a) => ({
        filename: a.filename,
        content: a.encoding === "base64" ? Buffer.from(a.content, "base64") : Buffer.from(a.content, "utf-8")
      }));
      const res = await resend.emails.send({
        from: fromAddr,
        to: opts.to.split(",").map((s) => s.trim()).filter(Boolean),
        ...opts.cc ? {
          cc: opts.cc.split(",").map((s) => s.trim()).filter(Boolean)
        } : {},
        subject: opts.subject,
        html: opts.html,
        ...resendAttachments && resendAttachments.length > 0 ? { attachments: resendAttachments } : {}
      });
      if (res?.error) {
        throw new Error(res.error?.message || "Resend API rejected request");
      }
      return {
        deliveredVia: "resend",
        fromEmail: config.resendFromEmail,
        fromName: primarySender.name,
        signName: primarySender.name,
        signTitle: primarySender.title,
        usedFallback: true,
        fallbackReason: failureReasons.join("; ")
      };
    } catch (resendErr) {
      failureReasons.push(`Resend fallback: ${resendErr?.message || "Failed"}`);
    }
  }
  const combinedMsg = failureReasons.join(" | ") || "No email service configured. Please verify credentials in Developer Settings > Email Senders.";
  const error = new Error(combinedMsg);
  if (combinedMsg.includes("535") || combinedMsg.includes("Authentication Failed")) {
    error.code = "EAUTH";
    error.responseCode = 535;
  }
  throw error;
}

// src/shared/bulkEmailService.ts
import { doc as doc2, getDoc as getDoc2, runTransaction } from "firebase/firestore";
var BULK_JOBS_DOC_NAME = "bulkEmailJobs";
var inMemoryJobs = /* @__PURE__ */ new Map();
async function persistBulkJobState(fbDb, job) {
  inMemoryJobs.set(job.jobId, job);
  if (!fbDb) return;
  try {
    const jobDocRef = doc2(fbDb, "settings", BULK_JOBS_DOC_NAME);
    await runTransaction(fbDb, async (tx) => {
      const snap = await tx.get(jobDocRef);
      const existing = snap.exists() && snap.data()?.jobs && typeof snap.data().jobs === "object" ? { ...snap.data().jobs } : {};
      existing[job.jobId] = job;
      const sorted = Object.values(existing).sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || "")).slice(0, 8);
      const compactMap = {};
      sorted.forEach((j) => {
        compactMap[j.jobId] = j;
      });
      tx.set(
        jobDocRef,
        { jobs: compactMap, updatedAt: (/* @__PURE__ */ new Date()).toISOString() },
        { merge: true }
      );
    });
  } catch (e) {
    console.warn("Could not persist bulk email job state:", e);
  }
}
async function appendBulkActivityLog(fbDb, job) {
  if (!fbDb) return;
  try {
    const logDocRef = doc2(fbDb, "settings", "activityLogs");
    await runTransaction(fbDb, async (tx) => {
      const snap = await tx.get(logDocRef);
      const existing = snap.exists() && Array.isArray(snap.data()?.entries) ? snap.data().entries : [];
      const newEntry = {
        id: `bulk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        actor: job.actor || "system",
        actorRole: job.actor === "admin" || job.actor === "marketing@xmonks.com" ? "admin" : "client_partner",
        area: job.area,
        action: `Server bulk email: ${job.label}`,
        summary: `Dispatched "${job.label}" to ${job.total} recipient(s): ${job.delivered} delivered, ${job.failed} failed`,
        targetId: job.jobId,
        targetLabel: job.label,
        details: {
          delivered: job.delivered,
          failed: job.failed,
          total: job.total
        }
      };
      tx.set(
        logDocRef,
        { entries: [newEntry, ...existing].slice(0, 400), updatedAt: (/* @__PURE__ */ new Date()).toISOString() },
        { merge: true }
      );
    });
  } catch (e) {
    console.warn("Could not write bulk dispatch activity log:", e);
  }
}
function registerBulkEmailRoutes(app, deps) {
  app.post("/api/email/bulk-send", async (req, res) => {
    const fbDb = deps.getDb();
    const {
      jobId: clientJobId,
      senderId,
      cc,
      sharedAttachments,
      emails,
      label = "Bulk Email Dispatch",
      actor = "admin",
      area = "resources"
    } = req.body || {};
    if (!Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ error: "At least one recipient email is required." });
    }
    const jobId = typeof clientJobId === "string" && clientJobId.trim() ? clientJobId.trim() : `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const job = {
      jobId,
      label: String(label),
      actor: String(actor),
      area: area === "journey" || area === "participants" || area === "email" ? area : "resources",
      status: "running",
      total: emails.length,
      processed: 0,
      delivered: 0,
      failed: 0,
      startedAt: (/* @__PURE__ */ new Date()).toISOString(),
      results: [],
      logs: [
        {
          type: "info",
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          message: `\u{1F680} [SERVER QUEUE] Starting "${label}" for ${emails.length} recipient(s) via ${senderId === "saurav" ? "Saurav Tiwari" : "Gaurav Arora"}...`
        }
      ]
    };
    await persistBulkJobState(fbDb, job);
    for (let i = 0; i < emails.length; i++) {
      const item = emails[i];
      const recipientEmail = String(item?.to || "").trim();
      const recipientName = String(item?.name || recipientEmail || "Participant").trim();
      const batch = item?.batch ? String(item.batch) : void 0;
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
          latencyMs: 0
        });
        job.logs.push({
          type: "error",
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          participantName: recipientName,
          email: recipientEmail || "N/A",
          batch,
          message: `\u274C [${i + 1}/${emails.length}] Skipped ${recipientName}: invalid email`
        });
        continue;
      }
      const t0 = Date.now();
      try {
        const sendRes = await sendMailWithFallback(fbDb, {
          senderId,
          to: recipientEmail,
          cc: item.cc || cc || void 0,
          subject: String(item.subject || ""),
          html: String(item.html || ""),
          attachments: item.attachments || (Array.isArray(sharedAttachments) ? sharedAttachments : void 0),
          allowFallback: true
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
          deliveredVia: sendRes.deliveredVia
        });
        job.logs.push({
          type: "success",
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          participantName: recipientName,
          email: recipientEmail,
          batch,
          latencyMs,
          message: `\u2705 [${i + 1}/${emails.length}] DELIVERED to ${recipientEmail} in ${latencyMs}ms${sendRes.usedFallback ? ` (fallback: ${sendRes.deliveredVia})` : ""}`
        });
      } catch (err) {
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
          latencyMs
        });
        job.logs.push({
          type: "error",
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          participantName: recipientName,
          email: recipientEmail,
          batch,
          latencyMs,
          errorReason: errMsg,
          message: `\u274C [${i + 1}/${emails.length}] FAILED for ${recipientEmail} (${latencyMs}ms) \u2014 ${errMsg}`
        });
        if (isGmailAuthError(err)) {
          job.status = "halted_auth_error";
          job.logs.push({
            type: "error",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            message: `\u{1F6D1} [HALTED] All configured mail senders rejected credentials (535). Halted remaining ${emails.length - (i + 1)} recipient(s).`
          });
          for (let j = i + 1; j < emails.length; j++) {
            const rem = emails[j];
            const remEmail = String(rem?.to || "N/A");
            const remName = String(rem?.name || remEmail || "Participant");
            job.failed += 1;
            job.processed += 1;
            job.results.push({
              name: remName,
              email: remEmail,
              batch: rem?.batch ? String(rem.batch) : void 0,
              status: "failed",
              error: `Cancelled: ${errMsg}`,
              latencyMs: 0
            });
          }
          break;
        }
      }
      if ((i + 1) % 3 === 0 || i === emails.length - 1) {
        await persistBulkJobState(fbDb, job);
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    if (job.status === "running") {
      job.status = "completed";
    }
    job.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    job.currentEmail = void 0;
    job.logs.push({
      type: "report",
      timestamp: job.finishedAt,
      message: `\u{1F4CA} [SERVER DISPATCH SUMMARY] Total: ${job.total} | Delivered: ${job.delivered} | Failed: ${job.failed}`
    });
    await persistBulkJobState(fbDb, job);
    await appendBulkActivityLog(fbDb, job);
    return res.status(job.status === "halted_auth_error" && job.delivered === 0 ? 500 : 200).json({
      success: job.delivered > 0 || job.failed === 0,
      job
    });
  });
  app.get("/api/email/bulk-status/:jobId", async (req, res) => {
    const { jobId } = req.params;
    const cached = inMemoryJobs.get(jobId);
    if (cached) {
      return res.json({ job: cached });
    }
    const fbDb = deps.getDb();
    if (fbDb) {
      try {
        const snap = await getDoc2(doc2(fbDb, "settings", BULK_JOBS_DOC_NAME));
        const jobs = snap.exists() ? snap.data()?.jobs : void 0;
        if (jobs && jobs[jobId]) {
          return res.json({ job: jobs[jobId] });
        }
      } catch {
      }
    }
    return res.status(404).json({ error: "Bulk email job not found." });
  });
}

// src/shared/journeyReminderService.ts
import { doc as doc5, setDoc as setDoc3 } from "firebase/firestore";

// src/shared/journeySchedule.ts
var DEFAULT_REMINDER_RECIPIENT = "karan.verma@xmonks.com";
var DEFAULT_REMINDER_DAYS_BEFORE = 2;
var DEFAULT_REMINDER_CONFIG = {
  enabled: true,
  recipientEmail: DEFAULT_REMINDER_RECIPIENT,
  ccEmail: "",
  daysBeforeTarget: DEFAULT_REMINDER_DAYS_BEFORE,
  senderId: "gaurav"
};
var POST_TEMPLATE_VERSION = 2;
var MENTORING_TEMPLATE_VERSION = 3;
var DEFAULT_BATCH_RECORDS = [
  { id: "66", name: "Batch 66", startDate: "2026-09-17" },
  { id: "67", name: "Batch 67", startDate: "2026-09-19" },
  { id: "68", name: "Batch 68", startDate: "2026-11-26" }
];
var DEPRECATED_POST_IDS = /* @__PURE__ */ new Set([
  "recordings_resources",
  "coaching_hours_logged",
  "feedback_nps",
  "cmm_tcc_updates",
  "alumni_followup"
]);
var DEPRECATED_MENTORING_IDS = /* @__PURE__ */ new Set([
  "mentoring_session_1",
  "mentoring_session_2",
  "mentoring_session_3",
  "mentoring_session_4",
  "mentoring_session_5",
  "mentoring_session_6",
  "mentoring_session_7",
  "mentoring_session_8",
  "mentoring_oral_assessment",
  "credential_cka_webinar"
]);
var DEFAULT_PRE_ITEMS = [
  {
    id: "whatsapp_cohort_group",
    title: "Create WhatsApp Cohort Group",
    description: "Create the cohort WhatsApp group, add participants, and share group norms, communication guidelines, and key program information.",
    phase: "pre",
    dueOffsetDays: -7,
    dayReference: "Day -7",
    timingLabel: "~1 week before",
    isDefault: true
  },
  {
    id: "share_prereads",
    title: "Share Pre-Read Documents (ICF Code of Ethics & ICF Core Competencies) + Welcome note",
    description: "Share essential pre-reads including the ICF Code of Ethics, ICF Core Competencies, Coaching log sheet, and selected articles to help participants familiarize themselves with the coaching framework.",
    phase: "pre",
    dueOffsetDays: -7,
    dayReference: "Day -7",
    timingLabel: "~1 week before",
    actionType: "resources",
    isDefault: true
  },
  {
    id: "calendar_invites",
    title: "Send Calendar Invites for All Sessions",
    description: "Send calendar invites for all 16 training sessions (Thursday\u2013Sunday, 6:00\u20139:30 PM) to ensure participants block the time in advance.",
    phase: "pre",
    dueOffsetDays: -7,
    dayReference: "Day -7",
    timingLabel: "~1 week before",
    actionType: "calendar_invites",
    isDefault: true
  },
  {
    id: "welcome_email",
    title: "Send Welcome Email",
    description: "Send a welcome note from the facilitator along with the Zoom link and a high-level overview of the program agenda.",
    phase: "pre",
    dueOffsetDays: -7,
    dayReference: "Day -7",
    timingLabel: "~1 week before",
    actionType: "welcome_email",
    defaultTemplateId: "journey-batch-welcome",
    sendButtonLabel: "Send Welcome Email",
    isDefault: true
  },
  {
    id: "eci_code_attendance",
    title: "ECI Code & Attendance",
    description: "Generate/confirm ECI Code and prepare class attendance sheet / system tracking for cohort sessions.",
    phase: "pre",
    dueOffsetDays: -4,
    dayReference: "Day -4",
    timingLabel: "~4 days before",
    isDefault: true
  },
  {
    id: "whatsapp_start_reminder",
    title: "WhatsApp Reminder for Program Start",
    description: "Share a brief reminder message in the cohort WhatsApp group including program start details and the Zoom link for easy access.",
    phase: "pre",
    dueOffsetDays: -2,
    dayReference: "Day -2",
    timingLabel: "2 days before",
    isDefault: true
  }
];
var DEFAULT_DURING_ITEMS = [
  {
    id: "during_share_podcast",
    title: "Share Podcast",
    description: "Committing to your own purpose / article.",
    phase: "during",
    dueOffsetDays: 2,
    dayReference: "Day 3",
    stageLabel: "During Training",
    isDefault: true
  },
  {
    id: "during_share_podcast_article",
    title: "Share Podcast & Article",
    description: "Share Learning coaching from the original gangster of coaching \u2013 xMonks Podcast.",
    phase: "during",
    dueOffsetDays: 3,
    dayReference: "Day 4",
    stageLabel: "During Training",
    isDefault: true
  },
  {
    id: "during_metaphor_linkedin_reminder",
    title: "Coaching Metaphor Assignment",
    description: "Reminder message for metaphor assignment requesting to tag LinkedIn profile of Gaurav and Preeti.",
    phase: "during",
    dueOffsetDays: 11,
    dayReference: "Day 12",
    stageLabel: "During Training",
    isDefault: true
  },
  {
    id: "during_metaphor_email_preeti",
    title: "Coaching Metaphor Assignment",
    description: "Reminder message for metaphor assignment requesting to email Preeti for compiling the assignment.",
    phase: "during",
    dueOffsetDays: 17,
    dayReference: "Day 18",
    stageLabel: "During Training",
    isDefault: true
  },
  {
    id: "during_feedback_survey",
    title: "Participant Feedback Survey",
    description: "Feedback form shared to gather participant insights on the program experience.",
    phase: "during",
    dueOffsetDays: 24,
    dayReference: "Day 25",
    timingLabel: "End of session",
    stageLabel: "During Training",
    actionType: "resource_email",
    defaultTemplateId: "feedback",
    sendButtonLabel: "Send Feedback Form",
    isDefault: true
  },
  {
    id: "during_feedback_group_message",
    title: "Feedback Group Reminder & Management Update",
    description: "Message to the group that we have shared the feedback asking them to share the feedback and share it with management on Thursday.",
    phase: "during",
    dueOffsetDays: 24,
    dayReference: "Day 25",
    timingLabel: "End of session",
    stageLabel: "During Training",
    isDefault: true
  },
  {
    id: "during_metaphor_diaries",
    title: "Metaphor Diaries",
    description: "Email Metaphor Diaries.",
    phase: "during",
    dueOffsetDays: 24,
    dayReference: "Day 25",
    timingLabel: "End of session",
    stageLabel: "During Training",
    actionType: "resource_email",
    defaultTemplateId: "gratitude-diaries",
    sendButtonLabel: "Send Metaphor Diaries",
    isDefault: true
  }
];
var DEFAULT_POST_ITEMS = [
  {
    id: "post_thank_you_note",
    title: "Thank-You Note",
    description: "Thank-you email summarizing key takeaways and next steps.",
    phase: "post",
    dueOffsetDays: 1,
    dayReference: "Day 26",
    timingLabel: "1 day after training",
    stageLabel: "Post-Engagement",
    actionType: "resource_email",
    defaultTemplateId: "journey-thank-you-wrapup",
    sendButtonLabel: "Send Thank-You Email",
    isDefault: true
  },
  {
    id: "post_dispatch_material",
    title: "Dispatch Participant Material",
    description: "Dispatch participant manuals and program materials (if applicable).",
    phase: "post",
    dueOffsetDays: 2,
    dayReference: "Day 27\u201330",
    timingLabel: "Within 4 days",
    stageLabel: "Post-Engagement",
    isDefault: true
  }
];
var DEFAULT_MENTORING_ITEMS = [
  {
    id: "mentoring_welcome_email",
    title: "Mentoring Communication",
    description: "Send Mentoring Journey welcome email (schedule, Oral Assessment Requirements doc, mandatory Google Form 3 days prior, Zoom ID: 319 114 1277 / Passcode: 9HW1GW).",
    phase: "mentoring",
    dueOffsetDays: 30,
    dayReference: "Day 30",
    timingLabel: "~3 weeks after training",
    stageLabel: "Mentoring & Credential Development Journey",
    stageGroup: "setup",
    actionType: "mentoring_email",
    defaultTemplateId: "journey-mentoring-comm",
    sendButtonLabel: "Send Mentoring Email",
    isDefault: true
  },
  {
    id: "mentoring_checkin_confirmation",
    title: "Participant Check-in & Batch Confirmation",
    description: "Verify mandatory Google Form check-in submissions and finalize confirmed participants joining the mentoring cohort.",
    phase: "mentoring",
    dueOffsetDays: 35,
    dayReference: "Day 35\u201339",
    timingLabel: "~2 weeks before mentoring",
    stageLabel: "Mentoring & Credential Development Journey",
    stageGroup: "setup",
    actionType: "mentoring_form",
    isDefault: true
  },
  {
    id: "mentoring_cohort_setup",
    title: "Mentoring Cohorts Setup",
    description: "Split cohort into even mentoring groups (min 10 per group; e.g. 24 \u2192 12+12, 36 \u2192 12\xD73) with Coach & Coachee columns (1\xD7 Coach & 1\xD7 Coachee, max 2).",
    phase: "mentoring",
    dueOffsetDays: 40,
    dayReference: "Day 40\u201345",
    timingLabel: "Before mentoring begins",
    stageLabel: "Mentoring & Credential Development Journey",
    stageGroup: "setup",
    actionType: "mentoring_setup",
    isDefault: true
  },
  {
    id: "mentoring_participant_sheet",
    title: "Participant Sheet Readiness",
    description: "Verify participant roster sheet, attendance status, and Coach/Coachee completion logs are up to date.",
    phase: "mentoring",
    stageLabel: "Mentoring",
    stageGroup: "sessions",
    actionType: "participants_view",
    isDefault: true
  },
  {
    id: "mentoring_practice_hours",
    title: "Coaching Practice Hours",
    description: "Track mandatory participant coaching practice hours during the mentoring period (Day 46\u201395).",
    phase: "mentoring",
    dueOffsetDays: 46,
    dayReference: "Day 46\u201395",
    timingLabel: "During mentoring period",
    stageLabel: "Mentoring (Coaching Practice Requirement)",
    stageGroup: "sessions",
    actionType: "participants_view",
    isDefault: true
  },
  {
    id: "mentoring_recording_submission",
    title: "Coaching Recording Submission",
    description: "Collect 25\u201340 min unedited coaching audio recording + verbatim transcript before final mentoring session.",
    phase: "mentoring",
    dueOffsetDays: 85,
    dayReference: "Day 85\u201390",
    timingLabel: "Before final mentoring session",
    stageLabel: "Mentoring (Coaching Submission)",
    stageGroup: "evaluation",
    isDefault: true
  },
  {
    id: "mentoring_feedback_email",
    title: "Feedback Email on Mentoring",
    description: "Send mentoring feedback survey / wrap-up email to participants after last session of mentoring.",
    phase: "mentoring",
    timingLabel: "After last session of mentoring",
    stageGroup: "evaluation",
    actionType: "resource_email",
    defaultTemplateId: "journey-mentoring-feedback",
    sendButtonLabel: "Send Mentoring Feedback",
    isDefault: true
  },
  {
    id: "tasc_certificate_release",
    title: "Certificate Release",
    description: "Issue official Erickson TASC certificate within 30 days upon completion of mentoring hours and evaluation.",
    phase: "mentoring",
    dueOffsetDays: 120,
    dayReference: "Day 120",
    timingLabel: "Within 30 days",
    stageLabel: "TASC Program Completion",
    stageGroup: "credentials",
    isDefault: true
  },
  {
    id: "credential_cka_material",
    title: "CKA Study Material",
    description: "Share ICF Coach Knowledge Assessment (CKA / credentialing exam) study materials and mock prep guides at end of mentoring.",
    phase: "mentoring",
    dueOffsetDays: 95,
    dayReference: "Day 95",
    timingLabel: "End of mentoring",
    stageLabel: "Credential Support",
    stageGroup: "credentials",
    isDefault: true
  },
  {
    id: "credential_acc_guidance",
    title: "ACC Application Guidance",
    description: "Provide step-by-step guidance post certification for submitting the ICF ACC credentialing application & coaching log.",
    phase: "mentoring",
    dueOffsetDays: 120,
    dayReference: "Day 120+",
    timingLabel: "Post certification",
    stageLabel: "Credential Support",
    stageGroup: "credentials",
    isDefault: true
  },
  {
    id: "credential_acc_clinic",
    title: "ACC Application Support Clinic",
    description: "Host live ACC application support clinic post certification to review submissions and resolve ICF filing queries.",
    phase: "mentoring",
    dueOffsetDays: 120,
    dayReference: "Day 120+",
    timingLabel: "Post certification",
    stageLabel: "Credential Support",
    stageGroup: "credentials",
    isDefault: true
  },
  {
    id: "credential_acc_completion",
    title: "ACC Completion & Congratulation",
    description: "Celebrate ACC credential completion and send congratulations email to certified ICF ACC coaches.",
    phase: "mentoring",
    dueOffsetDays: 120,
    dayReference: "Day 120+",
    timingLabel: "Post credentialing",
    stageLabel: "ACC Completion",
    stageGroup: "credentials",
    actionType: "resource_email",
    defaultTemplateId: "journey-acc-congratulations",
    sendButtonLabel: "Send Congratulations",
    isDefault: true
  }
];
var DEFAULT_DURING_BY_ID = new Map(DEFAULT_DURING_ITEMS.map((item) => [item.id, item]));
var DEFAULT_POST_BY_ID = new Map(DEFAULT_POST_ITEMS.map((item) => [item.id, item]));
var DEFAULT_MENTORING_BY_ID = new Map(DEFAULT_MENTORING_ITEMS.map((item) => [item.id, item]));
var DEFAULT_POST_IDS = new Set(DEFAULT_POST_ITEMS.map((item) => item.id));
var DEFAULT_MENTORING_IDS = new Set(DEFAULT_MENTORING_ITEMS.map((item) => item.id));
function syncItemActionMetadata(savedItem, def) {
  if (!def) return savedItem;
  const next = { ...savedItem };
  if (def.actionType && !next.actionType) next.actionType = def.actionType;
  if (def.defaultTemplateId && !next.defaultTemplateId) next.defaultTemplateId = def.defaultTemplateId;
  if (def.sendButtonLabel && !next.sendButtonLabel) next.sendButtonLabel = def.sendButtonLabel;
  return next;
}
function buildDefaultChecklist(phase) {
  const source = phase === "pre" ? DEFAULT_PRE_ITEMS : phase === "during" ? DEFAULT_DURING_ITEMS : phase === "post" ? DEFAULT_POST_ITEMS : DEFAULT_MENTORING_ITEMS;
  return source.map((item) => ({ ...item, completed: false }));
}
function resolveLegacyLaunchedCompletion(savedPre, savedPost) {
  const preDone = Boolean(savedPre?.length && savedPre.every((i) => i.completed));
  const postDone = Boolean(savedPost?.length && savedPost.every((i) => i.completed));
  if (!preDone || !postDone) return { allDone: false };
  const sample = savedPost?.find((i) => i.completedAt || i.completedBy) || savedPre?.find((i) => i.completedAt || i.completedBy);
  return {
    allDone: true,
    ...sample?.completedAt ? { completedAt: sample.completedAt } : {},
    ...sample?.completedBy ? { completedBy: sample.completedBy } : {}
  };
}
function reconcileDuringChecklist(savedItems, legacyDone) {
  if (savedItems && savedItems.length > 0) {
    return savedItems.map((item) => syncItemActionMetadata(item, DEFAULT_DURING_BY_ID.get(item.id)));
  }
  return DEFAULT_DURING_ITEMS.map((item) => ({
    ...item,
    completed: Boolean(legacyDone?.allDone),
    ...legacyDone?.allDone && legacyDone.completedAt ? { completedAt: legacyDone.completedAt } : {},
    ...legacyDone?.allDone && legacyDone.completedBy ? { completedBy: legacyDone.completedBy } : {}
  }));
}
function reconcilePostChecklist(savedItems, savedVersion, legacyDone) {
  if (!savedItems || savedItems.length === 0) {
    return buildDefaultChecklist("post");
  }
  const hasDeprecated = savedItems.some((item) => DEPRECATED_POST_IDS.has(item.id));
  if (savedVersion === POST_TEMPLATE_VERSION && !hasDeprecated) {
    return savedItems.map((item) => syncItemActionMetadata(item, DEFAULT_POST_BY_ID.get(item.id)));
  }
  const savedById = new Map(savedItems.map((item) => [item.id, item]));
  const reconciledDefaults = DEFAULT_POST_ITEMS.map((def) => {
    const prev = savedById.get(def.id);
    if (prev) {
      return {
        ...def,
        completed: Boolean(prev.completed),
        ...prev.targetDate ? { targetDate: prev.targetDate } : {},
        ...prev.completedAt ? { completedAt: prev.completedAt } : {},
        ...prev.completedBy ? { completedBy: prev.completedBy } : {},
        ...prev.notes ? { notes: prev.notes } : {}
      };
    }
    return {
      ...def,
      completed: Boolean(legacyDone?.allDone),
      ...legacyDone?.allDone && legacyDone.completedAt ? { completedAt: legacyDone.completedAt } : {},
      ...legacyDone?.allDone && legacyDone.completedBy ? { completedBy: legacyDone.completedBy } : {}
    };
  });
  const customItems = savedItems.filter(
    (item) => item.isDefault === false && !DEPRECATED_POST_IDS.has(item.id) && !DEFAULT_POST_IDS.has(item.id)
  );
  return [...reconciledDefaults, ...customItems];
}
function reconcileMentoringChecklist(savedItems, savedVersion) {
  if (!savedItems || savedItems.length === 0) {
    return buildDefaultChecklist("mentoring");
  }
  const hasDeprecated = savedItems.some((item) => DEPRECATED_MENTORING_IDS.has(item.id));
  if (savedVersion === MENTORING_TEMPLATE_VERSION && !hasDeprecated) {
    return savedItems.map((item) => syncItemActionMetadata(item, DEFAULT_MENTORING_BY_ID.get(item.id)));
  }
  const savedById = new Map(savedItems.map((item) => [item.id, item]));
  const reconciledDefaults = DEFAULT_MENTORING_ITEMS.map((def) => {
    const prev = savedById.get(def.id);
    return {
      ...def,
      completed: Boolean(prev?.completed),
      ...prev?.targetDate ? { targetDate: prev.targetDate } : {},
      ...prev?.completedAt ? { completedAt: prev.completedAt } : {},
      ...prev?.completedBy ? { completedBy: prev.completedBy } : {},
      ...prev?.notes ? { notes: prev.notes } : {}
    };
  });
  const customItems = savedItems.filter(
    (item) => item.isDefault === false && !DEPRECATED_MENTORING_IDS.has(item.id) && !DEFAULT_MENTORING_IDS.has(item.id)
  );
  return [...reconciledDefaults, ...customItems];
}
function resolveBatchJourneyRecord(batchId, batchName, fallbackStartDate, fallbackEndDate, saved) {
  const preChecklist = saved?.preChecklist?.length ? saved.preChecklist : buildDefaultChecklist("pre");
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
    startDate: saved?.startDate || fallbackStartDate || "",
    endDate: saved?.endDate || fallbackEndDate || "",
    preChecklist,
    duringChecklist,
    postChecklist,
    mentoringChecklist,
    ...saved?.mentoringSetup ? { mentoringSetup: saved.mentoringSetup } : {},
    postTemplateVersion: POST_TEMPLATE_VERSION,
    mentoringTemplateVersion: MENTORING_TEMPLATE_VERSION,
    batchNotes: saved?.batchNotes || "",
    ...saved?.updatedAt ? { updatedAt: saved.updatedAt } : {},
    ...saved?.updatedBy ? { updatedBy: saved.updatedBy } : {}
  };
}
function isValidYmd(dateStr) {
  return Boolean(dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim()));
}
function addDaysYmd(ymd, offsetDays) {
  const [year, month, day] = ymd.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day + offsetDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function ymdToLocalDate(ymd) {
  if (!isValidYmd(ymd || void 0)) return null;
  const [year, month, day] = ymd.trim().split("-").map(Number);
  const dt = new Date(year, month - 1, day, 9, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}
function formatYmdReadable(ymd) {
  const dt = ymdToLocalDate(ymd);
  if (!dt) return "Not set";
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}
function getTodayIstYmd(now = /* @__PURE__ */ new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
}
function getPhaseLabel(phase) {
  return phase === "pre" ? "Pre-Engagement" : phase === "during" ? "During Training" : phase === "post" ? "Post-Engagement" : "Mentoring & Credentialing";
}
function resolveItemTargetYmd(phase, item, startDate, endDate) {
  if (isValidYmd(item.targetDate)) {
    return item.targetDate.trim();
  }
  if (phase === "during" && item.dueOffsetDays === 24 && isValidYmd(endDate)) {
    return endDate.trim();
  }
  const anchor = phase === "pre" || phase === "during" ? startDate : isValidYmd(endDate) ? endDate : startDate;
  if (!isValidYmd(anchor) || item.dueOffsetDays === void 0) {
    return null;
  }
  return addDaysYmd(anchor.trim(), item.dueOffsetDays);
}
function resolveItemReminderYmd(targetYmd, daysBeforeTarget = DEFAULT_REMINDER_DAYS_BEFORE) {
  if (!isValidYmd(targetYmd || void 0)) return null;
  return addDaysYmd(targetYmd, -Math.max(0, Math.floor(daysBeforeTarget)));
}
function buildReminderKey(batchId, phase, itemId, targetYmd) {
  return `${batchId}|${phase}|${itemId}|${targetYmd}`;
}

// src/shared/journeyReminderCore.ts
import { doc as doc4, getDoc as getDoc4, runTransaction as runTransaction3, setDoc as setDoc2 } from "firebase/firestore";

// src/shared/batchJourneyStore.ts
import {
  collection,
  doc as doc3,
  documentId,
  getDoc as getDoc3,
  getDocs,
  onSnapshot,
  query,
  runTransaction as runTransaction2,
  where
} from "firebase/firestore";
var BATCH_JOURNEY_SHARD_PREFIX = "batchJourney_";
var DEFAULT_BY_PHASE = {
  pre: new Map(DEFAULT_PRE_ITEMS.map((i) => [i.id, i])),
  during: new Map(DEFAULT_DURING_ITEMS.map((i) => [i.id, i])),
  post: new Map(DEFAULT_POST_ITEMS.map((i) => [i.id, i])),
  mentoring: new Map(DEFAULT_MENTORING_ITEMS.map((i) => [i.id, i]))
};
function hydrateChecklistPhase(phase, items) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const defMap = DEFAULT_BY_PHASE[phase];
  return items.map((item) => {
    const def = defMap.get(item.id);
    if (!def || item.isDefault === false) return item;
    return {
      ...def,
      ...item,
      title: item.title || def.title,
      description: item.description || def.description,
      completed: Boolean(item.completed)
    };
  });
}
function hydrateBatchJourneyRecord(raw) {
  const hydratedPre = raw.preChecklist?.length ? hydrateChecklistPhase("pre", raw.preChecklist) : buildDefaultChecklist("pre");
  const legacyDone = resolveLegacyLaunchedCompletion(hydratedPre, raw.postChecklist);
  const hydratedDuring = reconcileDuringChecklist(
    hydrateChecklistPhase("during", raw.duringChecklist),
    legacyDone
  );
  const hydratedPost = reconcilePostChecklist(
    hydrateChecklistPhase("post", raw.postChecklist),
    raw.postTemplateVersion,
    legacyDone
  );
  const hydratedMentoring = reconcileMentoringChecklist(
    hydrateChecklistPhase("mentoring", raw.mentoringChecklist),
    raw.mentoringTemplateVersion
  );
  return {
    batchId: raw.batchId,
    batchName: raw.batchName || `Batch ${raw.batchId}`,
    startDate: raw.startDate || "",
    endDate: raw.endDate || "",
    preChecklist: hydratedPre,
    duringChecklist: hydratedDuring,
    postChecklist: hydratedPost,
    mentoringChecklist: hydratedMentoring,
    ...raw.mentoringSetup ? { mentoringSetup: raw.mentoringSetup } : {},
    postTemplateVersion: POST_TEMPLATE_VERSION,
    mentoringTemplateVersion: MENTORING_TEMPLATE_VERSION,
    ...raw.batchNotes ? { batchNotes: raw.batchNotes } : {},
    ...raw.updatedAt ? { updatedAt: raw.updatedAt } : {},
    ...raw.updatedBy ? { updatedBy: raw.updatedBy } : {}
  };
}
async function loadAllBatchJourneysOnce(fbDb) {
  const shardsQuery = query(
    collection(fbDb, "settings"),
    where(documentId(), ">=", BATCH_JOURNEY_SHARD_PREFIX),
    where(documentId(), "<", `${BATCH_JOURNEY_SHARD_PREFIX}\uF8FF`)
  );
  const [shardsSnap, legacySnap] = await Promise.all([
    getDocs(shardsQuery),
    getDoc3(doc3(fbDb, "settings", "batchJourneys"))
  ]);
  const merged = {};
  if (legacySnap.exists() && legacySnap.data()?.journeys) {
    const legMap = legacySnap.data().journeys;
    Object.entries(legMap).forEach(([id, raw]) => {
      if (!raw || typeof raw !== "object") return;
      const bId = raw.batchId || id;
      merged[bId] = hydrateBatchJourneyRecord({ ...raw, batchId: bId });
    });
  }
  shardsSnap.forEach((d) => {
    const raw = d.data();
    if (!raw || typeof raw !== "object") return;
    const bId = raw.batchId || d.id.slice(BATCH_JOURNEY_SHARD_PREFIX.length);
    if (!bId) return;
    merged[bId] = hydrateBatchJourneyRecord({ ...raw, batchId: bId });
  });
  return merged;
}

// src/shared/journeyReminderCore.ts
var MAX_ITEMS_PER_SWEEP = 60;
var CATCH_UP_GRACE_DAYS = 7;
var SENT_KEYS_RETENTION_DAYS = 180;
var CLAIM_TTL_MS = 5 * 60 * 1e3;
function sanitizeReminderConfig(raw) {
  const email = typeof raw?.recipientEmail === "string" && raw.recipientEmail.trim().includes("@") ? raw.recipientEmail.trim() : DEFAULT_REMINDER_RECIPIENT;
  const daysRaw = Number(raw?.daysBeforeTarget);
  const daysBeforeTarget = Number.isFinite(daysRaw) && daysRaw >= 0 && daysRaw <= 30 ? Math.floor(daysRaw) : DEFAULT_REMINDER_DAYS_BEFORE;
  return {
    enabled: raw?.enabled !== void 0 ? Boolean(raw.enabled) : true,
    recipientEmail: email,
    ccEmail: typeof raw?.ccEmail === "string" ? raw.ccEmail.trim() : "",
    daysBeforeTarget,
    senderId: typeof raw?.senderId === "string" && raw.senderId ? raw.senderId : "gaurav"
  };
}
function pruneSentKeysMap(rawSentKeys, todayIst) {
  const cutoffYmd = addDaysYmd(todayIst, -SENT_KEYS_RETENTION_DAYS);
  const cutoffMs = Date.now() - SENT_KEYS_RETENTION_DAYS * 864e5;
  const pruned = {};
  for (const [k, rec] of Object.entries(rawSentKeys || {})) {
    if (!rec || typeof rec !== "object") continue;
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
async function appendReminderActivityLog(fbDb, entryInput) {
  if (!fbDb) return;
  try {
    const logDocRef = doc4(fbDb, "settings", "activityLogs");
    await runTransaction3(fbDb, async (tx) => {
      const snap = await tx.get(logDocRef);
      const existing = snap.exists() && Array.isArray(snap.data()?.entries) ? snap.data().entries : [];
      const newEntry = {
        id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        actor: "system",
        actorRole: "system",
        area: "journey",
        action: entryInput.action,
        summary: entryInput.summary,
        ...entryInput.targetId ? { targetId: entryInput.targetId } : {},
        ...entryInput.targetLabel ? { targetLabel: entryInput.targetLabel } : {},
        ...entryInput.details ? { details: entryInput.details } : {}
      };
      tx.set(
        logDocRef,
        { entries: [newEntry, ...existing].slice(0, 400), updatedAt: (/* @__PURE__ */ new Date()).toISOString() },
        { merge: true }
      );
    });
  } catch (e) {
    console.warn("Could not write reminder activity log:", e);
  }
}
function buildChecklistReminderEmailHtml(params) {
  const phaseLabel = getPhaseLabel(params.phase);
  const targetDisplay = formatYmdReadable(params.targetDate);
  const startDisplay = params.startDate ? formatYmdReadable(params.startDate) : "Not set";
  const endDisplay = params.endDate ? formatYmdReadable(params.endDate) : "Not set";
  const portalUrl = resolvePortalPublicUrl();
  const safeDesc = (params.item.description || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeNotes = (params.item.notes || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const headingBadge = params.isTest ? "TEST REMINDER \xB7 " : params.isCatchUp ? "CATCH-UP REMINDER \xB7 " : "";
  const urgencyHeading = params.isCatchUp ? "Action Past / Due Target Date (Catch-Up Alert)" : `Action Due in ${params.daysBeforeTarget} Day${params.daysBeforeTarget === 1 ? "" : "s"} (or Upcoming)`;
  return `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <div style="background:linear-gradient(135deg,#0f172a 0%,#1d4ed8 100%);padding:22px 26px;color:#ffffff;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#bfdbfe;margin-bottom:6px;">
            ${headingBadge}Erickson Coaching India \xB7 Batch Journey Reminder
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

          ${safeDesc ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">${safeDesc}</p>` : ""}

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
            ${params.item.timingLabel ? `<tr>
                    <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Timing Window</td>
                    <td style="padding:8px 0;color:#334155;border-bottom:1px solid #f1f5f9;">${params.item.timingLabel}</td>
                  </tr>` : ""}
            ${safeNotes ? `<tr>
                    <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Recorded Notes</td>
                    <td style="padding:8px 0;color:#334155;border-bottom:1px solid #f1f5f9;">${safeNotes}</td>
                  </tr>` : ""}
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
async function loadJourneyReminderContext(fbDb) {
  if (!fbDb) {
    throw new Error("Server-side Firebase is not initialized.");
  }
  const [remSnap, savedJourneys, roiSnap] = await Promise.all([
    getDoc4(doc4(fbDb, "settings", "journeyReminders")),
    loadAllBatchJourneysOnce(fbDb),
    getDoc4(doc4(fbDb, "settings", "roiData"))
  ]);
  const remData = remSnap.exists() ? remSnap.data() : {};
  const config = sanitizeReminderConfig(remData?.config || DEFAULT_REMINDER_CONFIG);
  const rawSentKeys = remData?.sentKeys && typeof remData.sentKeys === "object" ? { ...remData.sentKeys } : {};
  const recentLogs = Array.isArray(remData?.recentLogs) ? [...remData.recentLogs] : [];
  const roiBatches = roiSnap.exists() && Array.isArray(roiSnap.data()?.batches) ? roiSnap.data().batches : [];
  const batchMetaMap = /* @__PURE__ */ new Map();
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
      endDate: b.endDate || existing?.endDate || ""
    });
  });
  Object.entries(savedJourneys).forEach(([id, j]) => {
    const existing = batchMetaMap.get(id);
    batchMetaMap.set(id, {
      id,
      name: j.batchName || existing?.name || `Batch ${id}`,
      startDate: j.startDate || existing?.startDate || "",
      endDate: j.endDate || existing?.endDate || ""
    });
  });
  const todayIst = getTodayIstYmd();
  const resolvedBatches = Array.from(batchMetaMap.values()).sort((a, b) => {
    const na = parseInt(a.id, 10);
    const nb = parseInt(b.id, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
    return b.id.localeCompare(a.id);
  }).map(
    (meta) => resolveBatchJourneyRecord(meta.id, meta.name, meta.startDate, meta.endDate, savedJourneys[meta.id])
  );
  const scheduleItems = [];
  const phases = ["pre", "during", "post", "mentoring"];
  for (const journey of resolvedBatches) {
    for (const phase of phases) {
      const list = phase === "pre" ? journey.preChecklist : phase === "during" ? journey.duringChecklist : phase === "post" ? journey.postChecklist : journey.mentoringChecklist;
      for (const item of list) {
        const targetDate = resolveItemTargetYmd(phase, item, journey.startDate, journey.endDate);
        if (!targetDate) continue;
        const reminderDate = resolveItemReminderYmd(targetDate, config.daysBeforeTarget) || targetDate;
        const catchUpEndDate = addDaysYmd(targetDate, CATCH_UP_GRACE_DAYS);
        const key = buildReminderKey(journey.batchId, phase, item.id, targetDate);
        const stored = rawSentKeys[key];
        const isSent = Boolean(stored && stored.status !== "sending");
        const isCatchUp = todayIst > targetDate && todayIst <= catchUpEndDate;
        let status;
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
          ...isSent && stored ? { sentRecord: stored } : {}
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
    resolvedBatches
  };
}
async function claimExecutionIdTx(fbDb, executionId) {
  const docRef = doc4(fbDb, "settings", "journeyReminders");
  return runTransaction3(fbDb, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists() ? snap.data() : {};
    const existingIds = data?.processedExecutionIds && typeof data.processedExecutionIds === "object" ? { ...data.processedExecutionIds } : {};
    if (existingIds[executionId]) {
      return false;
    }
    const entries = Object.entries(existingIds).slice(-49);
    const nextIds = Object.fromEntries(entries);
    nextIds[executionId] = (/* @__PURE__ */ new Date()).toISOString();
    tx.set(docRef, { processedExecutionIds: nextIds }, { merge: true });
    return true;
  });
}
async function claimReminderKeyTx(fbDb, entry, recipient, ownerId, todayIst) {
  const docRef = doc4(fbDb, "settings", "journeyReminders");
  return runTransaction3(fbDb, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists() ? snap.data() : {};
    const rawKeys = data?.sentKeys && typeof data.sentKeys === "object" ? { ...data.sentKeys } : {};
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
      sentAt: (/* @__PURE__ */ new Date()).toISOString(),
      triggerType: "auto",
      status: "sending",
      claimedAtMs: Date.now(),
      claimOwner: ownerId
    };
    tx.set(docRef, { sentKeys }, { merge: true });
    return true;
  });
}
async function finalizeReminderKeyTx(fbDb, sentRecord, todayIst, summaryOverride) {
  const docRef = doc4(fbDb, "settings", "journeyReminders");
  await runTransaction3(fbDb, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists() ? snap.data() : {};
    const rawKeys = data?.sentKeys && typeof data.sentKeys === "object" ? { ...data.sentKeys } : {};
    const sentKeys = pruneSentKeysMap(rawKeys, todayIst);
    const existingLogs = Array.isArray(data?.recentLogs) ? [...data.recentLogs] : [];
    sentKeys[sentRecord.key] = {
      ...sentRecord,
      status: "sent"
    };
    const nextLogs = [sentRecord, ...existingLogs].slice(0, 100);
    tx.set(
      docRef,
      {
        sentKeys,
        recentLogs: nextLogs,
        lastRunAt: (/* @__PURE__ */ new Date()).toISOString(),
        ...summaryOverride ? { lastRunSummary: summaryOverride } : {}
      },
      { merge: true }
    );
  });
}
async function releaseReminderClaimTx(fbDb, key, errorMessage) {
  const docRef = doc4(fbDb, "settings", "journeyReminders");
  await runTransaction3(fbDb, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists() ? snap.data() : {};
    const rawKeys = data?.sentKeys && typeof data.sentKeys === "object" ? { ...data.sentKeys } : {};
    if (rawKeys[key]?.status === "sending") {
      delete rawKeys[key];
    }
    tx.set(
      docRef,
      {
        sentKeys: rawKeys,
        lastErrorAt: (/* @__PURE__ */ new Date()).toISOString(),
        lastErrorMessage: errorMessage
      },
      { merge: true }
    );
  });
}
async function runJourneyReminderSweep(fbDb, options) {
  if (!fbDb) {
    return {
      skipped: true,
      reason: "Firebase not initialized",
      sentCount: 0,
      errors: [],
      remainingDue: 0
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
        errors: [],
        remainingDue: 0
      };
    }
  }
  const ctx = await loadJourneyReminderContext(fbDb);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (!ctx.config.enabled && triggerType !== "manual") {
    await setDoc2(
      doc4(fbDb, "settings", "journeyReminders"),
      {
        lastRunAt: nowIso,
        lastRunSummary: `Auto-reminders paused in settings (${triggerType}).`
      },
      { merge: true }
    );
    return {
      skipped: true,
      reason: "Auto-reminders disabled",
      sentCount: 0,
      errors: [],
      remainingDue: 0
    };
  }
  const allDue = ctx.scheduleItems.filter((entry) => entry.status === "due_now").sort(
    (a, b) => a.targetDate.localeCompare(b.targetDate) || a.reminderDate.localeCompare(b.reminderDate)
  );
  if (allDue.length === 0) {
    const prunedSentKeys = pruneSentKeysMap(ctx.sentKeys, ctx.todayIst);
    await setDoc2(
      doc4(fbDb, "settings", "journeyReminders"),
      {
        config: ctx.config,
        sentKeys: prunedSentKeys,
        lastRunAt: nowIso,
        lastRunSummary: `Checked ${ctx.scheduleItems.length} scheduled items (${ctx.todayIst} IST, via ${triggerType}) \xB7 0 due right now.`
      },
      { merge: true }
    );
    return {
      skipped: false,
      sentCount: 0,
      checked: ctx.scheduleItems.length,
      errors: [],
      remainingDue: 0
    };
  }
  const batchDue = allDue.slice(0, MAX_ITEMS_PER_SWEEP);
  const remainingDue = Math.max(0, allDue.length - batchDue.length);
  const ownerId = `${triggerType}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const errors = [];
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
      const subject = `${catchUpPrefix}[Reminder -${ctx.config.daysBeforeTarget}d \xB7 Target ${formatYmdReadable(entry.targetDate)}] ${entry.item.title} \xB7 ${entry.batchName}`;
      const html = buildChecklistReminderEmailHtml({
        batchName: entry.batchName,
        phase: entry.phase,
        item: entry.item,
        targetDate: entry.targetDate,
        reminderDate: entry.reminderDate,
        daysBeforeTarget: ctx.config.daysBeforeTarget,
        startDate: entry.startDate,
        endDate: entry.endDate,
        isCatchUp: entry.isCatchUp
      });
      const sendRes = await sendMailWithFallback(fbDb, {
        senderId: ctx.config.senderId || "gaurav",
        to: ctx.config.recipientEmail,
        cc: ctx.config.ccEmail || void 0,
        subject,
        html,
        allowFallback: true
      });
      const sentRecord = {
        key: entry.key,
        batchId: entry.batchId,
        batchName: entry.batchName,
        phase: entry.phase,
        itemId: entry.item.id,
        itemTitle: entry.item.title,
        targetDate: entry.targetDate,
        reminderDate: entry.reminderDate,
        recipient: ctx.config.recipientEmail,
        sentAt: (/* @__PURE__ */ new Date()).toISOString(),
        triggerType: triggerType === "manual" ? "manual" : "auto"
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
          usedFallback: sendRes.usedFallback
        }
      });
      await new Promise((r) => setTimeout(r, 120));
    } catch (sendErr) {
      const msg = `${entry.batchName} / ${entry.item.title}: ${sendErr?.message || "Send failed"}`;
      errors.push(msg);
      await releaseReminderClaimTx(fbDb, entry.key, msg);
      await appendReminderActivityLog(fbDb, {
        action: "Checklist reminder delivery failed",
        summary: `Failed to send reminder to ${ctx.config.recipientEmail} for "${entry.item.title}" (${entry.batchName}): ${sendErr?.message || "Unknown error"}`,
        targetId: entry.batchId,
        targetLabel: entry.batchName
      });
    }
  }
  const summaryText = `Sent ${sentCount} reminder email(s) to ${ctx.config.recipientEmail} (${ctx.todayIst} IST, via ${triggerType})${remainingDue > 0 ? ` \xB7 ${remainingDue} more queued` : ""}${errors.length ? ` \xB7 ${errors.length} failed` : ""}.`;
  await setDoc2(
    doc4(fbDb, "settings", "journeyReminders"),
    {
      config: ctx.config,
      lastRunAt: (/* @__PURE__ */ new Date()).toISOString(),
      lastRunSummary: summaryText,
      ...errors.length === 0 ? { lastErrorMessage: "" } : {}
    },
    { merge: true }
  );
  return {
    skipped: false,
    sentCount,
    remainingDue,
    hasMoreDue: remainingDue > 0,
    errors,
    summary: summaryText
  };
}

// src/shared/journeyReminderService.ts
function isAuthorizedCronGet(req) {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  if (cronSecret) {
    const authHeader = String(req.headers.authorization || "");
    const headerSecret = String(req.headers["x-cron-secret"] || "");
    return authHeader === `Bearer ${cronSecret}` || headerSecret === cronSecret;
  }
  if (req.headers["x-vercel-cron"]) return true;
  if (!process.env.VERCEL) {
    const ip = String(req.ip || req.socket?.remoteAddress || "");
    return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
  }
  return false;
}
function registerJourneyReminderService(app, deps) {
  let isLocalSweepRunning = false;
  async function runDueJourneyReminders(triggerType = "auto") {
    const fbDb = deps.getDb();
    if (!fbDb) {
      return {
        skipped: true,
        reason: "Firebase not initialized",
        sentCount: 0,
        errors: []
      };
    }
    if (isLocalSweepRunning) {
      return {
        skipped: true,
        reason: "Reminder sweep already running",
        sentCount: 0,
        errors: []
      };
    }
    isLocalSweepRunning = true;
    try {
      return await runJourneyReminderSweep(fbDb, { triggerType });
    } catch (err) {
      console.error("Journey reminder sweep error:", err);
      return {
        skipped: false,
        sentCount: 0,
        errors: [err?.message || "Reminder sweep failed"]
      };
    } finally {
      isLocalSweepRunning = false;
    }
  }
  app.get("/api/journey-reminders/status", async (_req, res) => {
    try {
      const fbDb = deps.getDb();
      const ctx = await loadJourneyReminderContext(fbDb);
      const rank = { due_now: 0, scheduled: 1, sent: 2 };
      const sortedUpcoming = [...ctx.scheduleItems].filter(
        (item) => item.status === "due_now" || item.status === "scheduled" || item.status === "sent"
      ).sort(
        (a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.reminderDate.localeCompare(b.reminderDate)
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
          completed: ctx.scheduleItems.filter((i) => i.status === "completed").length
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
          sentAt: u.sentRecord?.sentAt || null
        }))
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || "Failed to load reminder status." });
    }
  });
  app.post("/api/journey-reminders/config", async (req, res) => {
    const fbDb = deps.getDb();
    if (!fbDb) return res.status(500).json({ error: "Firebase not initialized." });
    try {
      const nextConfig = sanitizeReminderConfig(req.body || {});
      await setDoc3(
        doc5(fbDb, "settings", "journeyReminders"),
        { config: nextConfig, updatedAt: (/* @__PURE__ */ new Date()).toISOString() },
        { merge: true }
      );
      res.json({ success: true, config: nextConfig });
    } catch (err) {
      res.status(500).json({ error: err?.message || "Failed to save reminder configuration." });
    }
  });
  const handleRunRoute = async (req, res) => {
    if (req.method === "GET" && !isAuthorizedCronGet(req)) {
      return res.status(401).json({
        error: "Unauthorized cron invocation. Set CRON_SECRET and pass Authorization: Bearer <CRON_SECRET>."
      });
    }
    try {
      const triggerType = req.method === "GET" ? "cron" : "manual";
      const result = await runDueJourneyReminders(triggerType);
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ error: err?.message || "Failed to run reminder sweep." });
    }
  };
  app.get("/api/journey-reminders/run", handleRunRoute);
  app.post("/api/journey-reminders/run", handleRunRoute);
  app.post("/api/journey-reminders/send-item", async (req, res) => {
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
      const list = phase === "pre" ? targetBatch.preChecklist : phase === "during" ? targetBatch.duringChecklist : phase === "post" ? targetBatch.postChecklist : targetBatch.mentoringChecklist;
      const item = list.find((i) => i.id === String(itemId));
      if (!item) {
        return res.status(404).json({ error: `Checklist item ${itemId} not found.` });
      }
      const targetDate = resolveItemTargetYmd(
        phase,
        item,
        targetBatch.startDate,
        targetBatch.endDate
      ) || ctx.todayIst;
      const reminderDate = resolveItemReminderYmd(targetDate, ctx.config.daysBeforeTarget) || targetDate;
      const toEmail = typeof recipientOverride === "string" && recipientOverride.includes("@") ? recipientOverride.trim() : ctx.config.recipientEmail;
      const prefix = isTest ? "[TEST] " : "";
      const subject = `${prefix}[Reminder -${ctx.config.daysBeforeTarget}d \xB7 Target ${formatYmdReadable(targetDate)}] ${item.title} \xB7 ${targetBatch.batchName}`;
      const html = buildChecklistReminderEmailHtml({
        batchName: targetBatch.batchName,
        phase,
        item,
        targetDate,
        reminderDate,
        daysBeforeTarget: ctx.config.daysBeforeTarget,
        startDate: targetBatch.startDate,
        endDate: targetBatch.endDate,
        isTest: Boolean(isTest)
      });
      const sendRes = await sendMailWithFallback(fbDb, {
        senderId: ctx.config.senderId || "gaurav",
        to: toEmail,
        cc: ctx.config.ccEmail || void 0,
        subject,
        html,
        allowFallback: true
      });
      const key = buildReminderKey(targetBatch.batchId, phase, item.id, targetDate);
      const sentRecord = {
        key,
        batchId: targetBatch.batchId,
        batchName: targetBatch.batchName,
        phase,
        itemId: item.id,
        itemTitle: item.title,
        targetDate,
        reminderDate,
        recipient: toEmail,
        sentAt: (/* @__PURE__ */ new Date()).toISOString(),
        triggerType: isTest ? "test" : "manual"
      };
      const summaryOverride = `${isTest ? "Test reminder" : "Manual reminder"} sent to ${toEmail} for "${item.title}" (${targetBatch.batchName})${sendRes.usedFallback ? ` via ${sendRes.deliveredVia}` : ""}.`;
      if (!isTest) {
        await finalizeReminderKeyTx(fbDb, sentRecord, ctx.todayIst, summaryOverride);
      } else if (fbDb) {
        await setDoc3(
          doc5(fbDb, "settings", "journeyReminders"),
          {
            lastRunAt: (/* @__PURE__ */ new Date()).toISOString(),
            lastRunSummary: summaryOverride
          },
          { merge: true }
        );
      }
      await appendReminderActivityLog(fbDb, {
        action: isTest ? "Sent test checklist reminder" : "Sent manual checklist reminder",
        summary: `Sent ${isTest ? "test " : ""}reminder to ${toEmail} for "${item.title}" (${targetBatch.batchName}, Target: ${formatYmdReadable(targetDate)})`,
        targetId: targetBatch.batchId,
        targetLabel: targetBatch.batchName
      });
      res.json({ success: true, sentRecord, message: `Reminder sent to ${toEmail}!` });
    } catch (err) {
      console.error("Send item reminder error:", err);
      res.status(500).json({ error: err?.message || "Failed to send reminder email." });
    }
  });
  return { runDueJourneyReminders };
}
export {
  SESSION_COOKIE_NAME,
  getEmailSendersConfig,
  getSessionFromRequest,
  getTransporterForSender,
  invalidateEmailConfigCache,
  isGmailAuthError,
  registerAuthAndSecurityMiddleware,
  registerBulkEmailRoutes,
  registerJourneyReminderService,
  runJourneyReminderSweep,
  sanitizeZohoAccountsDomain,
  sanitizeZohoApiDomain,
  sendMailWithFallback
};

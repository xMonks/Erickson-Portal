import nodemailer from "nodemailer";
import { Resend } from "resend";
import { doc, getDoc } from "firebase/firestore";

export interface SenderInfo {
  user: string;
  pass: string;
  name: string;
  title: string;
}

export interface EmailSendersConfig {
  sender1: SenderInfo;
  sender2: SenderInfo;
  resendApiKey: string;
  resendFromEmail: string;
}

export interface TransporterResult {
  transporter: any;
  fromEmail: string;
  fromName: string;
  signName: string;
  signTitle: string;
  error: string | null;
}

export interface EmailAttachmentInput {
  filename: string;
  content: string;
  encoding?: "base64";
  contentType?: string;
}

export interface SendMailOptions {
  senderId?: string;
  to: string;
  cc?: string;
  subject: string;
  html: string;
  attachments?: EmailAttachmentInput[];
  allowFallback?: boolean;
}

export interface SendMailResult {
  deliveredVia: "gmail-sender1" | "gmail-sender2" | "resend";
  fromEmail: string;
  fromName: string;
  signName: string;
  signTitle: string;
  usedFallback: boolean;
  fallbackReason?: string;
}

let cachedConfig: { data: EmailSendersConfig; lastFetched: number } | null = null;

export function invalidateEmailConfigCache() {
  cachedConfig = null;
}

export function resolvePortalPublicUrl(): string {
  const candidates = [
    process.env.PORTAL_PUBLIC_URL,
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
  ];

  for (const raw of candidates) {
    const val = (raw || "").trim().replace(/\/$/, "");
    if (!val) continue;
    // Avoid sending users to stale local or Cloud Run dev preview domains from production emails
    if (process.env.VERCEL && (val.includes("localhost") || val.includes("ais-dev-"))) {
      continue;
    }
    return val;
  }

  return process.env.VERCEL || process.env.NODE_ENV === "production"
    ? "https://erickson-portal.vercel.app"
    : "http://localhost:3000";
}

export async function getEmailSendersConfig(fbDb: any): Promise<EmailSendersConfig> {
  if (cachedConfig && Date.now() - cachedConfig.lastFetched < 15_000) {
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

  const data: EmailSendersConfig = {
    sender1: { user: s1User, pass: s1Pass.replace(/\s+/g, ""), name: s1Name, title: s1Title },
    sender2: { user: s2User, pass: s2Pass.replace(/\s+/g, ""), name: s2Name, title: s2Title },
    resendApiKey,
    resendFromEmail,
  };

  cachedConfig = { data, lastFetched: Date.now() };
  return data;
}

export function buildTransporterResult(
  sender: SenderInfo
): TransporterResult {
  const cleanPass = (sender.pass || "").replace(/\s+/g, "");
  if (!sender.user || !cleanPass) {
    return {
      transporter: null,
      fromEmail: sender.user,
      fromName: sender.name,
      signName: sender.name,
      signTitle: sender.title,
      error: `Gmail App Password is not configured for ${sender.name} (${sender.user || "no email"}). Please set it in Developer Settings > Email Senders.`,
    };
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: sender.user.trim(),
      pass: cleanPass,
    },
  });

  return {
    transporter,
    fromEmail: sender.user,
    fromName: sender.name,
    signName: sender.name,
    signTitle: sender.title,
    error: null,
  };
}

export async function getTransporterForSender(
  fbDb: any,
  senderId?: string
): Promise<TransporterResult> {
  const config = await getEmailSendersConfig(fbDb);
  const isSaurav = senderId === "saurav";
  return buildTransporterResult(isSaurav ? config.sender2 : config.sender1);
}

export function isGmailAuthError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || "");
  return (
    err.code === "EAUTH" ||
    err.responseCode === 535 ||
    msg.includes("535") ||
    msg.includes("Authentication Failed")
  );
}

export async function sendMailWithFallback(
  fbDb: any,
  opts: SendMailOptions
): Promise<SendMailResult> {
  const config = await getEmailSendersConfig(fbDb);
  const allowFallback = opts.allowFallback !== false;

  const primaryKey: "sender1" | "sender2" = opts.senderId === "saurav" ? "sender2" : "sender1";
  const secondaryKey: "sender1" | "sender2" = primaryKey === "sender1" ? "sender2" : "sender1";

  const order: Array<"sender1" | "sender2"> = allowFallback
    ? [primaryKey, secondaryKey]
    : [primaryKey];

  const formattedAttachments = Array.isArray(opts.attachments)
    ? opts.attachments
        .filter((att) => att && att.filename && att.content)
        .map((att) => ({
          filename: String(att.filename),
          content: String(att.content),
          encoding: att.encoding === "base64" ? ("base64" as const) : undefined,
          contentType: att.contentType ? String(att.contentType) : undefined,
        }))
    : undefined;

  const failureReasons: string[] = [];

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
        cc: opts.cc || undefined,
        subject: opts.subject,
        html: opts.html,
        ...(formattedAttachments && formattedAttachments.length > 0
          ? { attachments: formattedAttachments }
          : {}),
      });

      return {
        deliveredVia: key === "sender1" ? "gmail-sender1" : "gmail-sender2",
        fromEmail: tr.fromEmail,
        fromName: tr.fromName,
        signName: tr.signName,
        signTitle: tr.signTitle,
        usedFallback: idx > 0,
        ...(idx > 0 ? { fallbackReason: failureReasons.join("; ") } : {}),
      };
    } catch (err: any) {
      const msg = isGmailAuthError(err)
        ? `Gmail Authentication Failed (535 Bad Credentials) for ${tr.fromEmail}`
        : err?.message || "Gmail SMTP failed";
      failureReasons.push(`${sender.name}: ${msg}`);
    }
  }

  // Secondary fallback to Resend HTTP API if configured
  if (allowFallback && config.resendApiKey) {
    try {
      const resend = new Resend(config.resendApiKey);
      const primarySender = config[primaryKey];
      const fromAddr = config.resendFromEmail.includes("<")
        ? config.resendFromEmail
        : `${primarySender.name} <${config.resendFromEmail}>`;

      const resendAttachments = formattedAttachments?.map((a) => ({
        filename: a.filename,
        content:
          a.encoding === "base64"
            ? Buffer.from(a.content, "base64")
            : Buffer.from(a.content, "utf-8"),
      }));

      const res = await resend.emails.send({
        from: fromAddr,
        to: opts.to
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        ...(opts.cc
          ? {
              cc: opts.cc
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            }
          : {}),
        subject: opts.subject,
        html: opts.html,
        ...(resendAttachments && resendAttachments.length > 0
          ? { attachments: resendAttachments }
          : {}),
      });

      if ((res as any)?.error) {
        throw new Error((res as any).error?.message || "Resend API rejected request");
      }

      return {
        deliveredVia: "resend",
        fromEmail: config.resendFromEmail,
        fromName: primarySender.name,
        signName: primarySender.name,
        signTitle: primarySender.title,
        usedFallback: true,
        fallbackReason: failureReasons.join("; "),
      };
    } catch (resendErr: any) {
      failureReasons.push(`Resend fallback: ${resendErr?.message || "Failed"}`);
    }
  }

  const combinedMsg =
    failureReasons.join(" | ") ||
    "No email service configured. Please verify credentials in Developer Settings > Email Senders.";
  const error: any = new Error(combinedMsg);
  if (combinedMsg.includes("535") || combinedMsg.includes("Authentication Failed")) {
    error.code = "EAUTH";
    error.responseCode = 535;
  }
  throw error;
}

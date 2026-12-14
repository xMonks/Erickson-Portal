import express from "express";
import cors from "cors";
import nodemailer from "nodemailer";
import { google } from "googleapis";
import { GoogleGenAI } from "@google/genai";
import { readFileSync } from "fs";
import path from "path";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, doc, getDoc, setDoc, runTransaction } from "firebase/firestore";

const app = express();

app.use(cors());
app.use(express.json({ limit: "25mb" }));

// Initialize server-side Firebase
let fbDb: any = null;
try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  const firebaseConfig = JSON.parse(readFileSync(configPath, "utf-8"));
  const fbApp = initializeApp(firebaseConfig, "firebase-server-app-vercel");
  fbDb = getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);
  console.log("Firebase server-side connection initialized on Vercel.");
} catch (err) {
  console.error("Failed to initialize server-side Firebase connection on Vercel:", err);
}

// Dynamic Gmail Transporter Manager with Firestore settings/emailConfig override
interface SenderInfo {
  user: string;
  pass: string;
  name: string;
  title: string;
}

let cachedEmailConfig: {
  sender1: SenderInfo;
  sender2: SenderInfo;
  lastFetched: number;
} | null = null;

async function getEmailSendersConfig(): Promise<{ sender1: SenderInfo; sender2: SenderInfo }> {
  if (cachedEmailConfig && (Date.now() - cachedEmailConfig.lastFetched < 15000)) {
    return cachedEmailConfig;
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

  if (fbDb) {
    try {
      const docRef = doc(fbDb, "settings", "emailConfig");
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const d = docSnap.data();
        if (d.sender1User && typeof d.sender1User === "string") s1User = d.sender1User.trim();
        if (d.sender1Password && typeof d.sender1Password === "string") s1Pass = d.sender1Password.trim().replace(/\s+/g, "");
        if (d.sender1Name && typeof d.sender1Name === "string") s1Name = d.sender1Name.trim();
        if (d.sender1Title && typeof d.sender1Title === "string") s1Title = d.sender1Title.trim();

        if (d.sender2User && typeof d.sender2User === "string") s2User = d.sender2User.trim();
        if (d.sender2Password && typeof d.sender2Password === "string") s2Pass = d.sender2Password.trim().replace(/\s+/g, "");
        if (d.sender2Name && typeof d.sender2Name === "string") s2Name = d.sender2Name.trim();
        if (d.sender2Title && typeof d.sender2Title === "string") s2Title = d.sender2Title.trim();
      }
    } catch (e) {
      console.warn("Could not read settings/emailConfig in serverless:", e);
    }
  }

  cachedEmailConfig = {
    sender1: { user: s1User, pass: s1Pass.replace(/\s+/g, ""), name: s1Name, title: s1Title },
    sender2: { user: s2User, pass: s2Pass.replace(/\s+/g, ""), name: s2Name, title: s2Title },
    lastFetched: Date.now()
  };

  return cachedEmailConfig;
}

async function getTransporterForSender(senderId?: string) {
  const config = await getEmailSendersConfig();
  const isSaurav = senderId === "saurav";
  const sender = isSaurav ? config.sender2 : config.sender1;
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
      pass: cleanPass,
    },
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

// API routes
app.post("/api/add-to-calendar", async (req, res) => {
  const { email, eventId, calendarId } = req.body;
  if (!email) return res.status(400).json({ error: "Email is required" });

  try {
    const targetEventId = eventId || process.env.GOOGLE_CALENDAR_EVENT_ID;
    if (!targetEventId) {
      return res.status(500).json({ error: "No Event ID provided in request or server secrets." });
    }

    let authClient;
    if (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
      authClient = new google.auth.JWT({
        email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n').replace(/"/g, ''),
        scopes: ['https://www.googleapis.com/auth/calendar.events']
      });
    } else if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN) {
      authClient = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET
      );
      authClient.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
    } else {
      return res.status(500).json({ error: "Missing Google Calendar credentials." });
    }

    const calendar = google.calendar({ version: "v3", auth: authClient });
    
    let finalEventId = targetEventId;
    let finalCalendarId = calendarId || "marketing@xmonks.com";

    if (finalEventId.length > 30 && !finalEventId.includes('_') && !finalEventId.includes('-')) {
      try {
        const decoded = Buffer.from(finalEventId, 'base64').toString('utf8');
        if (decoded.includes(' ')) {
          const parts = decoded.split(' ');
          finalEventId = parts[0];
          if (parts.length > 1 && parts[1].includes('@')) {
            finalCalendarId = parts[1];
          }
        }
      } catch (e) {
        console.log("Not a base64 string");
      }
    }
    
    if (finalEventId.includes('_')) {
      finalEventId = finalEventId.split('_')[0];
    }

    const eventRes = await calendar.events.get({
      calendarId: finalCalendarId,
      eventId: finalEventId,
    });

    const event = eventRes.data;
    const attendees = event.attendees || [];
    
    if (!attendees.find((a: any) => a.email.toLowerCase() === email.toLowerCase())) {
      attendees.push({ email });
      await calendar.events.patch({
        calendarId: finalCalendarId,
        eventId: finalEventId,
        sendUpdates: "all",
        requestBody: { attendees },
      });
    }

    res.status(200).json({ message: "Successfully added to calendar API." });
  } catch (err: any) {
    console.error("Calendar API error:", err);
    res.status(500).json({ error: "Failed to add to calendar. " + (err.message || "") });
  }
});

app.post("/api/send-email", async (req, res) => {
  const { 
    clientName, 
    clientEmail, 
    isTest, 
    ccEmail, 
    courseDatesPart1, 
    courseDatesPart2, 
    courseTimings, 
    courseTimingNote,
    batchStartDate, 
    senderId,
    zoomLink,
    zoomMeetingId,
    zoomPasscode,
    zoomButtonLabel
  } = req.body;

  if (!clientName || !clientEmail) {
    return res.status(400).json({ error: "Client name and email are required." });
  }

  // Determine sender details via dynamic config
  const senderData = await getTransporterForSender(senderId);
  const selectedTransporter = senderData.transporter;
  const fromEmail = senderData.fromEmail;
  const fromName = senderData.fromName;
  const signName = senderData.signName;
  const signTitle = senderData.signTitle;

  const subject = "Welcome: The Art and Science of Coaching (The Essentials Course) by Erickson Coaching International (India Team)";
  const finalSubject = isTest ? `[TEST] ${subject}` : subject;
  const ccRecipient = ccEmail || undefined;

  let part1 = courseDatesPart1;
  let part2 = courseDatesPart2;
  let timings = courseTimings;
  let timingNote = courseTimingNote;
  let startD = batchStartDate;
  let zoomUrl = zoomLink;
  let zoomId = zoomMeetingId;
  let zoomPass = zoomPasscode;
  let zoomLabel = zoomButtonLabel;

  // 1. Always fetch the latest master settings from Firestore (configured in Developer tab)
  if (fbDb) {
    try {
      const docRef = doc(fbDb, 'settings', 'calendarLinks');
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.courseDatesPart1) part1 = data.courseDatesPart1;
        if (data.courseDatesPart2) part2 = data.courseDatesPart2;
        if (data.courseTimings) timings = data.courseTimings;
        if (data.courseTimingNote !== undefined) timingNote = data.courseTimingNote;
        if (data.batchStartDate) startD = data.batchStartDate;
        if (data.zoomLink) zoomUrl = data.zoomLink;
        if (data.zoomMeetingId !== undefined && data.zoomMeetingId !== null && data.zoomMeetingId !== "") {
          zoomId = data.zoomMeetingId;
        }
        if (data.zoomPasscode !== undefined && data.zoomPasscode !== null && data.zoomPasscode !== "") {
          zoomPass = data.zoomPasscode;
        }
        if (data.zoomButtonLabel) zoomLabel = data.zoomButtonLabel;
      }
    } catch (e) {
      console.error("Failed to fetch settings from firestore in backend send-email:", e);
    }
  }

  // 2. Allow client override when explicitly provided
  if (zoomLink) {
    zoomUrl = zoomLink;
  }
  if (zoomMeetingId) {
    zoomId = zoomMeetingId;
  }
  if (zoomPasscode) {
    zoomPass = zoomPasscode;
  }

  // 3. Fallback to the active default Zoom URL if still missing
  if (!zoomUrl) {
    zoomUrl = "https://us06web.zoom.us/j/85070565878?pwd=VCLc9OaHuJAaxWnWiPrj3ybPjiH8M3.1";
  }

  // 4. Auto-extract Zoom Meeting ID & Passcode from zoomUrl only when missing
  if (zoomUrl) {
    const idMatch = zoomUrl.match(/\/j\/([0-9]+)/);
    if (idMatch && idMatch[1] && !zoomId) {
      const digits = idMatch[1];
      if (digits.length === 11) {
        zoomId = `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`;
      } else if (digits.length === 10 || digits.length === 9) {
        zoomId = `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
      } else {
        zoomId = digits;
      }
    }
    const pwdMatch = zoomUrl.match(/[?&]pwd=([^&#]+)/);
    if (pwdMatch && pwdMatch[1] && !zoomPass) {
      zoomPass = decodeURIComponent(pwdMatch[1]);
    }
  }

  part1 = part1 || "26th Nov - 29th Nov, 2026 & 03rd Dec - 06th Dec, 2026";
  part2 = part2 || "10th Dec - 13th Dec, 2026 & 17th Dec - 20th Dec, 2026";
  timings = timings || "06:00 PM - 09:30 PM IST (Indian Standard Time)";
  zoomUrl = zoomUrl || "https://us06web.zoom.us/j/85070565878?pwd=VCLc9OaHuJAaxWnWiPrj3ybPjiH8M3.1";
  zoomId = zoomId || "850 7056 5878";
  zoomPass = zoomPass || "462023";
  zoomLabel = zoomLabel || "Join Zoom Meeting";

  const parseTimings = (str?: string) => {
    if (!str) return { startTime: "6:00 PM", endTime: "9:30 PM", durationText: "3.50 hours" };
    const clean = str.replace(/\s+/g, " ").trim();
    const parts = clean.split(/\s*[-–—]\s*|\s+to\s+/i);
    if (parts.length >= 2) {
      let p1 = parts[0].trim();
      let p2 = parts[1].trim();
      let p2NoTz = p2.replace(/\b(IST|EST|EDT|CST|CDT|PST|PDT|UTC|GMT)\b/gi, "").trim();
      const p2PeriodMatch = p2NoTz.match(/(AM|PM)/i);
      let p2Period = p2PeriodMatch ? p2PeriodMatch[1].toUpperCase() : "";
      const p1PeriodMatch = p1.match(/(AM|PM)/i);
      let p1Period = p1PeriodMatch ? p1PeriodMatch[1].toUpperCase() : "";
      const getHM = (s: string) => {
        const m = s.match(/(\d+)(?::(\d+))?/);
        if (!m) return null;
        return { h: parseInt(m[1], 10), min: m[2] ? parseInt(m[2], 10) : 0 };
      };
      const hm1 = getHM(p1);
      const hm2 = getHM(p2NoTz);
      if (hm1 && hm2) {
        if (hm1.h >= 13 || hm2.h >= 13) {
          if (hm1.h >= 12) p1Period = "PM"; else p1Period = "AM";
          if (hm2.h >= 12) p2Period = "PM"; else p2Period = "AM";
          if (hm1.h > 12) hm1.h -= 12;
          if (hm2.h > 12) hm2.h -= 12;
        } else {
          if (!p1Period && p2Period) {
            if (p2Period === "PM" && hm1.h >= 1 && hm1.h <= 7) p1Period = "PM";
            else if (p2Period === "PM" && hm1.h >= 8 && hm1.h <= 11) p1Period = "AM";
            else p1Period = p2Period;
          } else if (!p2Period && p1Period) {
            p2Period = p1Period;
          } else if (!p1Period && !p2Period) {
            p1Period = (hm1.h >= 1 && hm1.h <= 7) ? "PM" : "AM";
            p2Period = "PM";
          }
        }
        let totalMins1 = (hm1.h % 12) * 60 + hm1.min;
        if (p1Period === "PM") totalMins1 += 12 * 60;
        let totalMins2 = (hm2.h % 12) * 60 + hm2.min;
        if (p2Period === "PM") totalMins2 += 12 * 60;
        let diff = totalMins2 - totalMins1;
        if (diff < 0) diff += 24 * 60;
        const hours = diff / 60;
        const durationText = Number.isInteger(hours) ? `${hours}.00 hours` : `${hours.toFixed(2)} hours`;
        const formatPart = (hm: { h: number; min: number }, period: string) => {
          const minStr = hm.min > 0 ? (hm.min < 10 ? `0${hm.min}` : `${hm.min}`) : "00";
          return `${hm.h}:${minStr} ${period}`;
        };
        return {
          startTime: formatPart(hm1, p1Period),
          endTime: formatPart(hm2, p2Period),
          durationText
        };
      }
    }
    return { startTime: clean, endTime: "", durationText: "3.50 hours" };
  };

  const buildTimingParagraph = (tms?: string, customNote?: string) => {
    if (customNote && customNote.trim()) return customNote.trim();
    const parsed = parseTimings(tms);
    if (parsed.startTime && parsed.endTime) {
      return `Please note that Part I & II Online consists of 16 live online Zoom sessions each lasting ${parsed.durationText} with an expectation of approximately 45 minutes of outside class time work per online session. We will start at ${parsed.startTime} every day and conclude by ${parsed.endTime}.`;
    }
    if (tms && tms.trim()) {
      return `Please note that Part I & II Online consists of 16 live online Zoom sessions with an expectation of approximately 45 minutes of outside class time work per online session. Sessions will start at ${tms} every day.`;
    }
    return `Please note that Part I & II Online consists of 16 live online Zoom sessions each lasting 3.50 hours with an expectation of approximately 45 minutes of outside class time work per online session. We will start at 6:00 PM every day and conclude by 9:30 PM.`;
  };

  const timingParagraph = buildTimingParagraph(timings, timingNote);

  const extractStartDate = (part1String: string, explicitStart?: string) => {
    if (explicitStart) return explicitStart;
    const firstSegment = part1String.split("&")[0].trim();
    const startPart = firstSegment.split("-")[0].trim();
    const yearMatch = firstSegment.match(/\b(20\d{2})\b/);
    const year = yearMatch ? `, ${yearMatch[1]}` : "";
    return `${startPart}${year}`;
  };

  const startDateFormatted = extractStartDate(part1, startD);

  const emailHtml = `
        <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1a1a; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
          <div style="background-color: #0056b3; padding: 40px 20px; text-align: center;">
            <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700;">Welcome to Your Coaching Journey</h1>
          </div>
          <div style="padding: 32px 24px;">
            <p style="font-size: 16px; margin-bottom: 24px;">Dear ${clientName},</p>
            <p style="font-size: 16px; margin-bottom: 16px;">Warm greetings!</p>
            <p style="font-size: 16px; margin-bottom: 16px;">I would like to personally welcome you to <strong>‘The Art & Science of Coaching (The Essentials Course)’</strong>.</p>
            <p style="font-size: 16px; margin-bottom: 16px;">Congratulations and sincere gratitude for trusting us as your partner in your Coaching Journey. Coaching is about you as a whole person: your values, goals, work, balance, fulfillment, and life purpose.</p>
            
            <blockquote style="border-left: 4px solid #0056b3; padding-left: 16px; margin: 24px 0; font-style: italic; color: #4b5563;">
              "The battle is to reduce the gap between Who I know/ believe/ think I am and Who I want to BE. The real self and the expected self."
            </blockquote>

            <p style="font-size: 16px; margin-bottom: 16px;">The world of Coaching is an exciting space in which we Inspire, Implement, Integrate, and Celebrate our client’s insights and accomplishments. Coaching allows us to unblock that ability in us. We are passionate about supporting you to extend your reach and become even more than you dreamed possible.</p>
            
            <p style="font-size: 16px; margin-bottom: 16px;">It’s an exciting time for Erickson Coaching International (India Team) and xMonks (Inspire Coaching Systems) as we continue to grow and adapt, remaining always curious, customer-focused, authentic, vulnerable, and committed. Our organization is going through a very humbling phase where we are doing several transformational interventions with many esteemed organizations in the country.</p>
            
            <p style="font-size: 16px; margin-bottom: 16px;">With just a few days from the upcoming online batch of "The Art and Science of Coaching (The Essentials Course)" starting ${startDateFormatted}, I would like to share the following details with you:</p>

            <div style="background-color: #f3f4f6; border-radius: 8px; padding: 24px; margin: 32px 0;">
              <h2 style="font-size: 18px; font-weight: 700; margin-top: 0; margin-bottom: 16px; color: #0056b3;">Course Details</h2>
              <p style="margin-bottom: 8px;"><strong>Dates:</strong></p>
              <p style="margin-bottom: 4px; padding-left: 12px;">Part I: ${part1}</p>
              <p style="margin-bottom: 16px; padding-left: 12px;">Part II: ${part2}</p>
              
              <p style="margin-bottom: 16px;"><strong>Timings:</strong> ${timings}</p>
              
              <div style="margin-top: 24px;">
                <a href="${zoomUrl}" target="_blank" style="display: inline-block; background-color: #0056b3; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">${zoomLabel}</a>
              </div>
              ${(zoomId || zoomPass) ? `
              <p style="font-size: 14px; margin-top: 16px; color: #6b7280; font-family: 'Courier New', Courier, monospace;">
                ${zoomId ? `Meeting ID: ${zoomId}<br>` : ''}
                ${zoomPass ? `Passcode: ${zoomPass}` : ''}
              </p>` : ''}
            </div>

            <p style="font-size: 14px; color: #6b7280; margin-bottom: 24px;">
              ${timingParagraph}
            </p>

            <p style="font-size: 16px; margin-bottom: 16px;">Before we close, our sincere thanks to you once again for trusting us and bringing your expertise to this program. You, as an organization leader, have the vision, the knowledge, and the experience to add tremendous value to the workshop. Throughout this program, we ask you to stay engaged, and curious, keep us proactive and help us shape the future of Coaching in India.</p>

            <p style="font-size: 16px; margin-bottom: 16px;">We all have it in us to thrive and be the best version of ourselves. We look forward to the magic we’ll co-create in your life. Get ready for super exciting sessions. I wish you all the very best for your Coaching journey and assure you of our utmost commitment. Should you need any clarification, please feel free to reach out to me.</p>

            <p style="font-size: 16px; margin-bottom: 16px;">My personal respect and thanks go out to all of you. Let’s change the world, one conversation at a time!</p>

            <div style="margin-top: 40px; padding-top: 24px; border-top: 1px solid #e5e7eb;">
              <p style="margin-bottom: 4px; font-weight: 600;">Great Regards,</p>
              <p style="margin-bottom: 4px; font-weight: 700; color: #0056b3;">${signName}</p>
              <p style="margin: 0; font-size: 14px; color: #6b7280;">${signTitle}</p>
            </div>
          </div>
        </div>
      `;

  try {
    if (selectedTransporter) {
      await selectedTransporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: clientEmail,
        cc: ccRecipient,
        subject: finalSubject,
        html: emailHtml,
      });
      return res.status(200).json({ message: `Email sent successfully via ${fromName}!` });
    }

    return res.status(500).json({ 
      error: senderData.error || `No email service configured for ${fromName}. Please verify credentials in Developer Settings > Email Senders.`
    });

  } catch (err: any) {
    console.error("Email error:", err);
    let errorMsg = err.message || "Failed to send email. Check your credentials.";
    if (err.code === "EAUTH" || err.responseCode === 535 || (err.message && err.message.includes("535"))) {
      errorMsg = `Gmail Authentication Failed (535 Bad Credentials) for ${fromEmail}. The Gmail App Password is invalid or expired. Please update it in Developer Settings > Email Senders.`;
    }
    res.status(500).json({ error: errorMsg, code: err.code });
  }
});

app.post("/api/send-generic-email", async (req, res) => {
  const { to, cc, subject, html, senderId, attachments } = req.body;
  if (!to || !subject || !html) {
    return res.status(400).json({ error: "To, subject and html are required." });
  }
  try {
    const senderData = await getTransporterForSender(senderId);
    const selectedTransporter = senderData.transporter;
    const fromEmail = senderData.fromEmail;
    const fromName = senderData.fromName;

    if (!selectedTransporter) {
      return res.status(500).json({ 
        error: senderData.error || "Email service not configured for the selected sender. Please update credentials in Developer Settings > Email Senders." 
      });
    }

    const formattedAttachments = Array.isArray(attachments)
      ? attachments
          .filter((att: any) => att && att.filename && att.content)
          .map((att: any) => ({
            filename: String(att.filename),
            content: String(att.content),
            encoding: att.encoding === "base64" ? "base64" : undefined,
            contentType: att.contentType ? String(att.contentType) : undefined,
          }))
      : undefined;

    await selectedTransporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to,
      cc: cc || undefined,
      subject,
      html,
      ...(formattedAttachments && formattedAttachments.length > 0
        ? { attachments: formattedAttachments }
        : {}),
    });
    return res.status(200).json({ message: `Email sent successfully via ${fromName}!` });
  } catch (err: any) {
    console.error("Generic Email error:", err);
    let errorMsg = err.message || "Failed to send email.";
    if (err.code === "EAUTH" || err.responseCode === 535 || (err.message && err.message.includes("535"))) {
      errorMsg = `Gmail Authentication Failed (535 Bad Credentials). Google rejected the app password for this sender. Please update the Gmail App Password in Developer Settings > Email Senders.`;
    }
    res.status(500).json({ error: errorMsg, code: err.code });
  }
});

// Email Senders Management & Verification Endpoints
app.get("/api/email/status", async (req, res) => {
  try {
    const config = await getEmailSendersConfig();
    const mask = (p: string) => (p && p.length >= 8 ? `${p.slice(0, 3)}••••••••${p.slice(-3)}` : (p ? "••••••••" : ""));
    res.json({
      sender1: {
        name: config.sender1.name,
        email: config.sender1.user,
        title: config.sender1.title,
        isConfigured: Boolean(config.sender1.user && config.sender1.pass),
        maskedPassword: mask(config.sender1.pass),
        hasPassword: Boolean(config.sender1.pass),
      },
      sender2: {
        name: config.sender2.name,
        email: config.sender2.user,
        title: config.sender2.title,
        isConfigured: Boolean(config.sender2.user && config.sender2.pass),
        maskedPassword: mask(config.sender2.pass),
        hasPassword: Boolean(config.sender2.pass),
      }
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/email/save-config", async (req, res) => {
  try {
    const {
      sender1User,
      sender1Password,
      sender1Name,
      sender1Title,
      sender2User,
      sender2Password,
      sender2Name,
      sender2Title
    } = req.body;

    if (fbDb) {
      const payload: any = {
        updatedAt: new Date().toISOString()
      };
      if (sender1User !== undefined) payload.sender1User = sender1User.trim();
      if (sender1Password !== undefined) payload.sender1Password = sender1Password.trim().replace(/\s+/g, "");
      if (sender1Name !== undefined) payload.sender1Name = sender1Name.trim();
      if (sender1Title !== undefined) payload.sender1Title = sender1Title.trim();

      if (sender2User !== undefined) payload.sender2User = sender2User.trim();
      if (sender2Password !== undefined) payload.sender2Password = sender2Password.trim().replace(/\s+/g, "");
      if (sender2Name !== undefined) payload.sender2Name = sender2Name.trim();
      if (sender2Title !== undefined) payload.sender2Title = sender2Title.trim();

      await setDoc(doc(fbDb, "settings", "emailConfig"), payload, { merge: true });
    }

    cachedEmailConfig = null; // Invalidate cache
    res.json({ success: true, message: "Email sender credentials saved successfully!" });
  } catch (e: any) {
    console.error("Error saving email config:", e);
    res.status(500).json({ error: e.message || "Failed to save email configuration." });
  }
});

app.post("/api/email/test-connection", async (req, res) => {
  try {
    const { senderId, user, pass } = req.body;
    let targetUser = user;
    let targetPass = pass;

    if (!targetUser || !targetPass) {
      const config = await getEmailSendersConfig();
      const s = senderId === "saurav" ? config.sender2 : config.sender1;
      targetUser = targetUser || s.user;
      targetPass = targetPass || s.pass;
    }

    if (!targetUser || !targetPass) {
      return res.status(400).json({
        success: false,
        error: "Sender email and 16-character Google App Password are required to test."
      });
    }

    const cleanPass = targetPass.trim().replace(/\s+/g, "");
    const testTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: targetUser.trim(),
        pass: cleanPass,
      },
    });

    const startTime = Date.now();
    await testTransporter.verify();
    const latencyMs = Date.now() - startTime;

    res.json({
      success: true,
      latencyMs,
      message: `Gmail SMTP authenticated successfully for ${targetUser}!`
    });
  } catch (err: any) {
    console.error("SMTP verify error:", err);
    let errorMsg = err.message || "Failed to authenticate with Gmail SMTP.";
    if (err.code === "EAUTH" || err.responseCode === 535 || (err.message && err.message.includes("535"))) {
      errorMsg = `Gmail Authentication Failed (535 Bad Credentials). Google rejected the username or app password. Please verify:
1. You are using a 16-character Google App Password (not regular password).
2. 2-Step Verification is enabled on the Google Account.
3. No trailing spaces or typos.`;
    }
    res.status(400).json({
      success: false,
      error: errorMsg,
      code: err.code,
      responseCode: err.responseCode
    });
  }
});

app.post("/api/email/send-test", async (req, res) => {
  try {
    const { senderId, testRecipient, user, pass } = req.body;
    if (!testRecipient) {
      return res.status(400).json({ error: "Test recipient email is required." });
    }

    let targetUser = user;
    let targetPass = pass;
    let targetName = senderId === "saurav" ? "Saurav Tiwari" : "Gaurav Arora";

    if (!targetUser || !targetPass) {
      const config = await getEmailSendersConfig();
      const s = senderId === "saurav" ? config.sender2 : config.sender1;
      targetUser = targetUser || s.user;
      targetPass = targetPass || s.pass;
      targetName = s.name;
    }

    if (!targetUser || !targetPass) {
      return res.status(400).json({ error: "Missing sender credentials." });
    }

    const cleanPass = targetPass.trim().replace(/\s+/g, "");
    const testTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: targetUser.trim(),
        pass: cleanPass,
      },
    });

    await testTransporter.sendMail({
      from: `"${targetName}" <${targetUser}>`,
      to: testRecipient.trim(),
      subject: `[TEST] Erickson Portal Delivery Verification`,
      html: `
        <div style="font-family: sans-serif; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; max-width: 500px;">
          <h2 style="color: #0056b3; margin-top: 0;">Email Verification Successful!</h2>
          <p>This test email confirms that <strong>${targetName}</strong> (&lt;${targetUser}&gt;) can successfully dispatch emails through the Erickson Coaching India Portal.</p>
          <p style="color: #64748b; font-size: 13px;">Sent at: ${new Date().toLocaleString()}</p>
        </div>
      `
    });

    res.json({ success: true, message: `Test email sent successfully to ${testRecipient} via ${targetUser}!` });
  } catch (err: any) {
    console.error("Test send error:", err);
    let errorMsg = err.message || "Failed to send test email.";
    if (err.code === "EAUTH" || err.responseCode === 535 || (err.message && err.message.includes("535"))) {
      errorMsg = `Gmail Authentication Failed (535 Bad Credentials). Google rejected the app password.`;
    }
    res.status(500).json({ error: errorMsg });
  }
});

// =========================================================================
// Automated Journey Checklist Email Reminders (Self-contained for Vercel)
// =========================================================================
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

function jBuildDefaultChecklist(phase: JourneyPhase): JourneyChecklistItem[] {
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

function jIsValidYmd(str?: string): str is string {
  return Boolean(str && /^\d{4}-\d{2}-\d{2}$/.test(str.trim()));
}

function jAddDaysYmd(ymd: string, offsetDays: number): string {
  const [y, m, d] = ymd.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function jFormatYmdReadable(ymd?: string | null): string {
  if (!jIsValidYmd(ymd || undefined)) return "Not set";
  const [y, m, d] = (ymd as string).trim().split("-").map(Number);
  return new Date(y, m - 1, d, 9, 0, 0, 0).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function jGetTodayIstYmd(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function jGetPhaseLabel(phase: JourneyPhase): string {
  return phase === "pre"
    ? "Pre-Engagement"
    : phase === "during"
    ? "During Training"
    : phase === "post"
    ? "Post-Engagement"
    : "Mentoring & Credentialing";
}

function jResolveBatchRecord(
  batchId: string,
  batchName: string,
  fallbackStart: string,
  fallbackEnd: string,
  saved?: Partial<BatchJourneyRecord>
): BatchJourneyRecord {
  const preChecklist = saved?.preChecklist?.length ? saved.preChecklist : jBuildDefaultChecklist("pre");
  const preDone = Boolean(saved?.preChecklist?.length && saved.preChecklist.every((i) => i.completed));
  const postDone = Boolean(saved?.postChecklist?.length && saved.postChecklist.every((i) => i.completed));
  const legacyAllDone = preDone && postDone;

  const duringChecklist = saved?.duringChecklist?.length
    ? saved.duringChecklist
    : DEFAULT_DURING_ITEMS.map((item) => ({ ...item, completed: legacyAllDone }));

  let postChecklist: JourneyChecklistItem[];
  if (!saved?.postChecklist?.length) {
    postChecklist = jBuildDefaultChecklist("post");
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
    mentoringChecklist = jBuildDefaultChecklist("mentoring");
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

function jResolveTargetYmd(
  phase: JourneyPhase,
  item: Pick<JourneyChecklistItem, "targetDate" | "dueOffsetDays">,
  startDate?: string,
  endDate?: string
): string | null {
  if (jIsValidYmd(item.targetDate)) return item.targetDate.trim();
  if (phase === "during" && item.dueOffsetDays === 24 && jIsValidYmd(endDate)) return endDate.trim();
  const anchor =
    phase === "pre" || phase === "during" ? startDate : jIsValidYmd(endDate) ? endDate : startDate;
  if (!jIsValidYmd(anchor) || item.dueOffsetDays === undefined) return null;
  return jAddDaysYmd(anchor.trim(), item.dueOffsetDays);
}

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

async function appendServerReminderActivityLog(entryInput: {
  action: string;
  summary: string;
  targetId?: string;
  targetLabel?: string;
  details?: Record<string, string | number | boolean>;
}) {
  if (!fbDb) return;
  try {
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
  const phaseLabel = jGetPhaseLabel(params.phase);
  const targetDisplay = jFormatYmdReadable(params.targetDate);
  const startDisplay = params.startDate ? jFormatYmdReadable(params.startDate) : "Not set";
  const endDisplay = params.endDate ? jFormatYmdReadable(params.endDate) : "Not set";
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
              Automated -${params.daysBeforeTarget} day reminder scheduled for ${jFormatYmdReadable(params.reminderDate)}.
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

async function loadJourneyReminderContext() {
  if (!fbDb) throw new Error("Server-side Firebase is not initialized.");
  const [remSnap, journeysSnap, roiSnap] = await Promise.all([
    getDoc(doc(fbDb, "settings", "journeyReminders")),
    getDoc(doc(fbDb, "settings", "batchJourneys")),
    getDoc(doc(fbDb, "settings", "roiData")),
  ]);
  const remData = remSnap.exists() ? remSnap.data() : {};
  const config = sanitizeReminderConfig(remData?.config || DEFAULT_REMINDER_CONFIG);
  const sentKeys: Record<string, SentReminderRecord> =
    remData?.sentKeys && typeof remData.sentKeys === "object" ? { ...remData.sentKeys } : {};
  const recentLogs: SentReminderRecord[] = Array.isArray(remData?.recentLogs) ? [...remData.recentLogs] : [];
  const savedJourneys: Record<string, Partial<BatchJourneyRecord>> =
    journeysSnap.exists() && journeysSnap.data()?.journeys ? journeysSnap.data().journeys : {};
  const roiBatches: Array<{ id?: string; name?: string; startDate?: string; endDate?: string }> =
    roiSnap.exists() && Array.isArray(roiSnap.data()?.batches) ? roiSnap.data().batches : [];

  const batchMetaMap = new Map<string, { id: string; name: string; startDate: string; endDate: string }>();
  DEFAULT_BATCH_RECORDS.forEach((b) => batchMetaMap.set(b.id, { id: b.id, name: b.name, startDate: b.startDate, endDate: "" }));
  roiBatches.forEach((b) => {
    const id = String(b.id || "").trim();
    if (!id) return;
    const existing = batchMetaMap.get(id);
    batchMetaMap.set(id, { id, name: b.name || existing?.name || `Batch ${id}`, startDate: b.startDate || existing?.startDate || "", endDate: b.endDate || existing?.endDate || "" });
  });
  Object.entries(savedJourneys).forEach(([id, j]) => {
    const existing = batchMetaMap.get(id);
    batchMetaMap.set(id, { id, name: j.batchName || existing?.name || `Batch ${id}`, startDate: j.startDate || existing?.startDate || "", endDate: j.endDate || existing?.endDate || "" });
  });

  const todayIst = jGetTodayIstYmd();
  const resolvedBatches = Array.from(batchMetaMap.values())
    .sort((a, b) => {
      const na = parseInt(a.id, 10);
      const nb = parseInt(b.id, 10);
      return !Number.isNaN(na) && !Number.isNaN(nb) ? nb - na : b.id.localeCompare(a.id);
    })
    .map((m) => jResolveBatchRecord(m.id, m.name, m.startDate, m.endDate, savedJourneys[m.id]));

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
        const targetDate = jResolveTargetYmd(phase, item, journey.startDate, journey.endDate);
        if (!targetDate) continue;
        const reminderDate = jAddDaysYmd(targetDate, -Math.max(0, Math.floor(config.daysBeforeTarget)));
        const key = `${journey.batchId}|${phase}|${item.id}|${targetDate}`;
        const sentRecord = sentKeys[key];
        const status = item.completed
          ? "completed"
          : sentRecord
          ? "sent"
          : todayIst >= reminderDate && todayIst <= targetDate
          ? "due_now"
          : todayIst < reminderDate
          ? "scheduled"
          : "past_unnotified";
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

app.get("/api/journey-reminders/status", async (req, res) => {
  try {
    const ctx = await loadJourneyReminderContext();
    const rank: Record<string, number> = { due_now: 0, scheduled: 1, sent: 2 };
    const sortedUpcoming = [...ctx.scheduleItems]
      .filter((item) => item.status === "due_now" || item.status === "scheduled" || item.status === "sent")
      .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.reminderDate.localeCompare(b.reminderDate));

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

app.post("/api/journey-reminders/config", async (req, res) => {
  if (!fbDb) return res.status(500).json({ error: "Firebase not initialized." });
  try {
    const nextConfig = sanitizeReminderConfig(req.body || {});
    await setDoc(doc(fbDb, "settings", "journeyReminders"), { config: nextConfig, updatedAt: new Date().toISOString() }, { merge: true });
    res.json({ success: true, config: nextConfig });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to save reminder configuration." });
  }
});

const handleJourneyRemindersRun = async (req: any, res: any) => {
  if (!fbDb) return res.status(500).json({ error: "Firebase not initialized." });
  const cronSecret = process.env.CRON_SECRET;
  if (req.method === "GET" && cronSecret && (req.headers.authorization || "") !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: "Unauthorized cron invocation." });
  }
  const triggerType = req.method === "GET" ? "cron" : "manual";
  const errors: string[] = [];
  let sentCount = 0;

  try {
    const ctx = await loadJourneyReminderContext();
    const nowIso = new Date().toISOString();
    if (!ctx.config.enabled && triggerType !== "manual") {
      await setDoc(doc(fbDb, "settings", "journeyReminders"), { lastRunAt: nowIso, lastRunSummary: "Auto-reminders paused in settings." }, { merge: true });
      return res.json({ success: true, skipped: true, reason: "Auto-reminders disabled", sentCount: 0, errors: [] });
    }
    const dueItems = ctx.scheduleItems.filter((entry) => entry.status === "due_now").slice(0, 25);
    if (dueItems.length === 0) {
      await setDoc(doc(fbDb, "settings", "journeyReminders"), { config: ctx.config, lastRunAt: nowIso, lastRunSummary: `Checked ${ctx.scheduleItems.length} scheduled items (${ctx.todayIst} IST, via ${triggerType}) · 0 due right now.` }, { merge: true });
      return res.json({ success: true, skipped: false, sentCount: 0, checked: ctx.scheduleItems.length, errors: [] });
    }
    const senderData = await getTransporterForSender(ctx.config.senderId || "gaurav");
    if (!senderData.transporter) {
      const msg = senderData.error || "Email transporter not configured.";
      await setDoc(doc(fbDb, "settings", "journeyReminders"), { lastRunAt: nowIso, lastRunSummary: `Failed: ${msg}` }, { merge: true });
      return res.status(500).json({ error: msg });
    }
    const updatedSentKeys = { ...ctx.sentKeys };
    const updatedLogs = [...ctx.recentLogs];
    for (const entry of dueItems) {
      try {
        const subject = `[Reminder -${ctx.config.daysBeforeTarget}d · Target ${jFormatYmdReadable(entry.targetDate)}] ${entry.item.title} · ${entry.batchName}`;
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
        await appendServerReminderActivityLog({
          action: "Sent checklist reminder email",
          summary: `Sent -${ctx.config.daysBeforeTarget}d reminder to ${ctx.config.recipientEmail} for "${entry.item.title}" (${entry.batchName}, Target: ${jFormatYmdReadable(entry.targetDate)})`,
          targetId: entry.batchId,
          targetLabel: entry.batchName,
        });
      } catch (sendErr: any) {
        errors.push(`${entry.batchName} / ${entry.item.title}: ${sendErr?.message || "Send failed"}`);
      }
    }
    const summaryText = `Sent ${sentCount} reminder email(s) to ${ctx.config.recipientEmail} (${ctx.todayIst} IST, via ${triggerType})${errors.length ? ` · ${errors.length} failed` : ""}.`;
    await setDoc(doc(fbDb, "settings", "journeyReminders"), { config: ctx.config, sentKeys: updatedSentKeys, recentLogs: updatedLogs.slice(0, 100), lastRunAt: new Date().toISOString(), lastRunSummary: summaryText }, { merge: true });
    res.json({ success: true, skipped: false, sentCount, errors, summary: summaryText });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to run reminder sweep." });
  }
};

app.get("/api/journey-reminders/run", handleJourneyRemindersRun);
app.post("/api/journey-reminders/run", handleJourneyRemindersRun);

app.post("/api/journey-reminders/send-item", async (req, res) => {
  const { batchId, phase, itemId, isTest, recipientOverride } = req.body || {};
  if (!batchId || !phase || !itemId) {
    return res.status(400).json({ error: "batchId, phase, and itemId are required." });
  }
  try {
    const ctx = await loadJourneyReminderContext();
    const targetBatch = ctx.resolvedBatches.find((b) => b.batchId === String(batchId));
    if (!targetBatch) return res.status(404).json({ error: `Batch ${batchId} not found.` });
    const list =
      phase === "pre"
        ? targetBatch.preChecklist
        : phase === "during"
        ? targetBatch.duringChecklist
        : phase === "post"
        ? targetBatch.postChecklist
        : targetBatch.mentoringChecklist;
    const item = list.find((i) => i.id === String(itemId));
    if (!item) return res.status(404).json({ error: `Checklist item ${itemId} not found.` });

    const targetDate = jResolveTargetYmd(phase as JourneyPhase, item, targetBatch.startDate, targetBatch.endDate) || ctx.todayIst;
    const reminderDate = jAddDaysYmd(targetDate, -Math.max(0, Math.floor(ctx.config.daysBeforeTarget)));
    const senderData = await getTransporterForSender(ctx.config.senderId || "gaurav");
    if (!senderData.transporter) return res.status(500).json({ error: senderData.error || "Email transporter not configured." });

    const toEmail = typeof recipientOverride === "string" && recipientOverride.includes("@") ? recipientOverride.trim() : ctx.config.recipientEmail;
    const subject = `${isTest ? "[TEST] " : ""}[Reminder -${ctx.config.daysBeforeTarget}d · Target ${jFormatYmdReadable(targetDate)}] ${item.title} · ${targetBatch.batchName}`;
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
    const key = `${targetBatch.batchId}|${phase}|${item.id}|${targetDate}`;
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
      await setDoc(doc(fbDb, "settings", "journeyReminders"), { config: ctx.config, sentKeys: nextSentKeys, recentLogs: nextLogs, lastRunAt: new Date().toISOString(), lastRunSummary: `${isTest ? "Test reminder" : "Manual reminder"} sent to ${toEmail} for "${item.title}" (${targetBatch.batchName}).` }, { merge: true });
    }
    await appendServerReminderActivityLog({
      action: isTest ? "Sent test checklist reminder" : "Sent manual checklist reminder",
      summary: `Sent ${isTest ? "test " : ""}reminder to ${toEmail} for "${item.title}" (${targetBatch.batchName}, Target: ${jFormatYmdReadable(targetDate)})`,
      targetId: targetBatch.batchId,
      targetLabel: targetBatch.batchName,
    });
    res.json({ success: true, sentRecord, message: `Reminder sent to ${toEmail}!` });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to send reminder email." });
  }
});

app.get("/api/latest-videos", async (req, res) => {
  try {
    const playlistId = "PL83z9Rmr_Lf66HvjSOhmIXmZYyJm2AX7I";
    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`);
    if (!response.ok) throw new Error("Failed to fetch RSS feed");
    const xml = await response.text();
    
    const videos = [];
    const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
    let match;
    
    while ((match = entryRegex.exec(xml)) !== null && videos.length < 4) {
      const entry = match[1];
      const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = entry.match(/<link rel="alternate" href="([\s\S]*?)"\/>/);
      const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
      
      if (titleMatch && linkMatch && idMatch) {
        videos.push({
          title: titleMatch[1].replace(/&amp;/g, '&'),
          url: linkMatch[1],
          id: idMatch[1],
          thumbnail: `https://i.ytimg.com/vi/${idMatch[1]}/maxresdefault.jpg`
        });
      }
    }
    
    res.json(videos);
  } catch (err) {
    console.error("Latest videos error:", err);
    res.status(500).json({ error: "Failed to fetch latest videos" });
  }
});

// Gemini API key state & lazy resolution (supports Firestore settings/aiConfig override & env var)
let customGeminiApiKey: string | null = null;

async function getEffectiveGeminiApiKey(): Promise<string> {
  if (customGeminiApiKey) {
    return customGeminiApiKey;
  }
  if (fbDb) {
    try {
      const aiDoc = await getDoc(doc(fbDb, "settings", "aiConfig"));
      if (aiDoc.exists()) {
        const data = aiDoc.data();
        if (data.apiKey && typeof data.apiKey === "string" && data.apiKey.trim()) {
          customGeminiApiKey = data.apiKey.trim();
          return customGeminiApiKey;
        }
      }
    } catch (e) {
      console.warn("Could not read settings/aiConfig from Firestore:", e);
    }
  }
  return (process.env.GEMINI_API_KEY || "").trim();
}

// Get Google Gen AI client with robust lazy-initialization
async function getGenAI(): Promise<GoogleGenAI> {
  const apiKey = await getEffectiveGeminiApiKey();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured. Please set it in Developer Settings > AI & Copilot or in Settings > Secrets.");
  }
  return new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
}

async function fetchProjectData() {
  if (!fbDb) {
    return { participants: [], transactions: [], settings: null };
  }
  try {
    // 1. Participants
    const partSnap = await getDocs(collection(fbDb, "participants"));
    const participants: any[] = [];
    partSnap.forEach((d) => {
      participants.push({ id: d.id, ...d.data() });
    });

    // 2. Transactions
    const transSnap = await getDocs(collection(fbDb, "adsBudgetTransactions"));
    const transactions: any[] = [];
    transSnap.forEach((d) => {
      transactions.push({ id: d.id, ...d.data() });
    });

    // 3. ROI settings
    let settings: any = null;
    try {
      const docRef = doc(fbDb, "settings", "roiData");
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        settings = docSnap.data();
      }
    } catch (e) {
      console.warn("Could not load settings/roiData", e);
    }

    return { participants, transactions, settings };
  } catch (err) {
    console.error("Error fetching project data from Firestore:", err);
    return { participants: [], transactions: [], settings: null };
  }
}

function assembleContext(participants: any[], transactions: any[], settings: any) {
  const totalParticipants = participants.length;
  
  const batchCounts: Record<string, number> = {};
  const categoryCounts: Record<string, number> = {};
  const cityCounts: Record<string, number> = {};
  const industryCounts: Record<string, number> = {};
  const sourceCounts: Record<string, number> = {};
  const genderCounts: Record<string, number> = {};
  const partnerCounts: Record<string, number> = {};
  const paymentStatusCounts: Record<string, number> = {};
  
  let totalFee = 0;
  let totalReceived = 0;
  let totalRemaining = 0;
  
  const debtors: any[] = [];
  
  // Multidimensional cross-tabulations and precise participant profiling
  const batchLeadMatrix: Record<string, Record<string, number>> = {};
  const batchCityMatrix: Record<string, Record<string, number>> = {};
  const rawParticipantRows: string[] = [];

  participants.forEach((p, idx) => {
    const b = p.batchNumber ? String(p.batchNumber) : 'Unassigned';
    const cat = (typeof p.programCategory === 'string' ? p.programCategory.trim() : '') || 'TASC Essentials';
    const rawLs = (p.leadSource || '').trim().replace(/\s+/g, ' ');
    const normalizedLs = rawLs
      ? (/^self[-\s]*created$/i.test(rawLs) ? 'Self Created' : rawLs.replace(/\b\w/g, (c: string) => c.toUpperCase()))
      : '';
    const s = normalizedLs || 'Direct/Referral';
    const c = p.city || 'Not specified';

    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    if (p.batchNumber) batchCounts[p.batchNumber] = (batchCounts[p.batchNumber] || 0) + 1;
    if (p.city) cityCounts[p.city] = (cityCounts[p.city] || 0) + 1;
    if (p.industry) industryCounts[p.industry] = (industryCounts[p.industry] || 0) + 1;
    if (normalizedLs) sourceCounts[normalizedLs] = (sourceCounts[normalizedLs] || 0) + 1;
    if (p.gender) genderCounts[p.gender] = (genderCounts[p.gender] || 0) + 1;
    if (p.clientPartner) partnerCounts[p.clientPartner] = (partnerCounts[p.clientPartner] || 0) + 1;
    
    const fee = Number(p.totalAmount) || 0;
    const received = Number(p.paymentReceived) || 0;
    const remaining = Number(p.remainingAmount) || 0;
    
    totalFee += fee;
    totalReceived += received;
    totalRemaining += remaining;
    
    if (remaining > 0) {
      debtors.push({
        name: `${p.firstName || ''} ${p.lastName || ''}`.trim(),
        email: p.email || 'N/A',
        batch: p.batchNumber || 'Unassigned',
        remaining
      });
    }
    
    let status = p.paymentStatus || 'Pending';
    if (!p.paymentStatus) {
      if (received >= fee && fee > 0) status = 'Paid';
      else if (received > 0) status = 'Partial';
      else status = 'Unpaid';
    }
    paymentStatusCounts[status] = (paymentStatusCounts[status] || 0) + 1;

    // Cross-tabulate Batch X Lead Source
    if (!batchLeadMatrix[b]) batchLeadMatrix[b] = {};
    batchLeadMatrix[b][s] = (batchLeadMatrix[b][s] || 0) + 1;

    // Cross-tabulate Batch X City
    if (!batchCityMatrix[b]) batchCityMatrix[b] = {};
    batchCityMatrix[b][c] = (batchCityMatrix[b][c] || 0) + 1;

    // Compile sanitized record
    const catLabel = (typeof p.programCategory === 'string' ? p.programCategory.trim() : '') || 'TASC Essentials';
    rawParticipantRows.push(`Record #${idx+1}: Program: ${catLabel} | Batch ${b} | Lead Source: ${s} | City: ${c} | Fee: INR ${fee} | Paid: INR ${received} | Status: ${status}`);
  });

  let matrixStr = "";
  Object.entries(batchLeadMatrix).forEach(([b, sources]) => {
    matrixStr += `  - Batch ${b}:\n`;
    Object.entries(sources).forEach(([s, count]) => {
      matrixStr += `    - Lead Source "${s}": ${count} students / enrollments\n`;
    });
  });

  let cityMatrixStr = "";
  Object.entries(batchCityMatrix).forEach(([b, cities]) => {
    cityMatrixStr += `  - Batch ${b}:\n`;
    Object.entries(cities).forEach(([c, count]) => {
      cityMatrixStr += `    - City "${c}": ${count} students\n`;
    });
  });

  let totalAdSpend = 0;
  let totalAdCredit = 0;
  const platformSpend: Record<string, number> = {};
  
  transactions.forEach(t => {
    const amt = Number(t.amount) || 0;
    if (t.type === 'spend') {
      totalAdSpend += amt;
      platformSpend[t.platform] = (platformSpend[t.platform] || 0) + amt;
    } else if (t.type === 'credit') {
      totalAdCredit += amt;
    }
  });

  let context = `
# ERICKSON COACHING INDIA - LIVE DATABASE ENVIRONMENT DATA CONTEXT
Generated at UTC: ${new Date().toISOString()}

## SUMMARY OF ENROLLMENT
- **Total Registered Students (All Batches/Cohorts):** ${totalParticipants} students
- **Program Category Distributions:**
${Object.entries(categoryCounts).map(([cat, c]) => `  - ${cat}: ${c} students`).join('\n')}
- **Cohort (Batch) Distributions:**
${Object.entries(batchCounts).map(([b, c]) => `  - Batch ${b}: ${c} students`).join('\n')}

## RETRIEVAL CROSS-REFERENCE MATRIX (BATCH-WISE BREAKDOWNS)
### Lead Sources per Cohort Batch:
${matrixStr || "  - No lead source mappings recorded."}

### Cities per Cohort Batch:
${cityMatrixStr || "  - No city mappings recorded."}

## FINANCIAL METRICS & RECEIVABLES
- **Total Revenue Forecasted (Fees):** INR ${totalFee.toLocaleString('en-IN')}
- **Total Payments Collected:** INR ${totalReceived.toLocaleString('en-IN')}
- **Total Outstanding Receivables (Balance Due):** INR ${totalRemaining.toLocaleString('en-IN')}
- **Collection Progress Percentage:** ${totalFee > 0 ? ((totalReceived / totalFee) * 100).toFixed(1) : '0'}%
- **Payment Status breakdown (Manual & Auto-computed):**
${Object.entries(paymentStatusCounts).map(([stat, count]) => `  - ${stat}: ${count} clients`).join('\n')}

- **List of Key Clients with Outstanding Receivables (Debtors):**
${debtors.slice(0, 30).map(d => `  - Name: ${d.name}, Email: ${d.email}, Cohort: Batch ${d.batch}, Balance: INR ${d.remaining.toLocaleString('en-IN')}`).join('\n')}

## ADVERTISING CAMPAIGNS & MARKETING CHANNELS
- **Total Ads Budget Spent:** INR ${totalAdSpend.toLocaleString('en-IN')}
- **Total Ads Credits Allocated:** INR ${totalAdCredit.toLocaleString('en-IN')}
- **Spendings per platform:**
${Object.entries(platformSpend).map(([platform, spend]) => `  - ${platform}: INR ${spend.toLocaleString('en-IN')}`).join('\n')}

- **Recent Advertising Ledger Transactions (Latest 20 entries):**
${transactions.slice(0, 20).map(t => `  - Date: ${t.date}, Platform: ${t.platform}, Type: ${t.type.toUpperCase()}, Amount: INR ${t.amount}, Narration: ${t.description}`).join('\n')}

## LEAD ACQUISITION & PARTNER ASSIGNMENTS
- **Lead Source distribution mapping (where clients signed up from):**
${Object.entries(sourceCounts).map(([src, count]) => `  - ${src || 'Direct/Referral'}: ${count} leads`).join('\n')}

- **Client Partner client assignment (Account Manager loads):**
${Object.entries(partnerCounts).map(([part, count]) => `  - ${part}: ${count} clients`).join('\n')}

## GEOGRAPHICAL & DEMOGRAPHY SPREAD
- **Cities representation (Hotspots):**
${Object.entries(cityCounts).map(([c, count]) => `  - ${c || 'Not specified'}: ${count} clients`).join('\n')}

- **Professional Industries representation:**
${Object.entries(industryCounts).map(([ind, count]) => `  - ${ind || 'Not specified'}: ${count} clients`).join('\n')}

- **Gender breakdown:**
${Object.entries(genderCounts).map(([g, count]) => `  - ${g || 'Not specified'}: ${count}`).join('\n')}

## SETTINGS & INTEGRATIONS
- **Use CRM Sync for live conversion tracking:** ${settings?.useCrmConversions ? 'ENABLED' : 'DISABLED'}
- **Current Standard course fee rate:** INR ${settings?.courseFee ? settings.courseFee.toLocaleString('en-IN') : '75,050'}
- **Registered ROI Cohort Targets:**
${settings?.batches ? settings.batches.map((b: any) => `  - ID: ${b.id}, Name: ${b.name}, Start Date: ${b.startDate}`).join('\n') : "No custom batch layouts initialized."}

## GRANULAR SANITIZED PARTICIPANT REGISTRY (COMPLETE ENROLLMENT LIST)
This is the database registry of all active enrollments. Scan these rows directly to do math, query/filter, and count precisely (e.g. how many from a specific lead source in a given batch):
${rawParticipantRows.join('\n') || "No student records registered."}
`;
  return context;
}

// AI Endpoint 1: Insights Generator
app.get("/api/ai/insights", async (req, res) => {
  try {
    const apiKey = await getEffectiveGeminiApiKey();
    if (!apiKey) {
      return res.status(200).json({
        success: false,
        error: "Gemini API key is not configured. Please add your key in Developer Settings > AI & Copilot or in Settings > Secrets.",
        isConfigured: false
      });
    }

    const { participants, transactions, settings } = await fetchProjectData();
    const context = assembleContext(participants, transactions, settings);

    const aiInstance = await getGenAI();
    const response = await aiInstance.models.generateContent({
      model: "gemini-3.8-flash",
      contents: `Based on the provided Erickson Coaching system database parameters, generate a high-level executive dashboard analysis. 
Return your response structured in a professional report using clear Markdown. 
In the report, compile:
1. **Cohort & Enrollment Momentum**: Analysis of cohort performance, which batch displays strongest recruitment momentum, and lead source effectiveness.
2. **Financial Performance Overview**: Critique outstanding fees, collection metrics, and suggest financial collection safety rules.
3. **Marketing ROI Insights**: Correlate ad platform spend against lead sources and conversions, diagnosing which ad platform has the strongest ROI/efficiency and which needs optimization.
4. **Strategic Priorities**: 3-4 concrete, data-based recommendations for management strictly derived from this data to accelerate enrollment and cash collection.

Here is the system data context:
${context}`,
      config: {
        systemInstruction: "You are the Erickson Coaching India Portal Lead Business Strategist. Address the business admins with a professional, metrics-driven slate, keeping the report data-honest and strictly using the project data."
      }
    });

    res.json({
      success: true,
      isConfigured: true,
      report: response.text,
      stats: {
        totalParticipants: participants.length,
        totalFee: participants.reduce((acc, p) => acc + (Number(p.totalAmount) || 0), 0),
        totalReceived: participants.reduce((acc, p) => acc + (Number(p.paymentReceived) || 0), 0),
        totalRemaining: participants.reduce((acc, p) => acc + (Number(p.remainingAmount) || 0), 0),
        totalAdSpend: transactions.filter(t => t.type === 'spend').reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
      }
    });
  } catch (err: any) {
    console.error("AI Insights Endpoint Error:", err);
    res.status(500).json({ error: "Failed to generate AI Insights: " + err.message });
  }
});

// AI Endpoint 2: Interactive Chatbox (AI Copilot with gemini-3.8-flash)
app.post("/api/ai/chat", async (req, res) => {
  try {
    const { messages } = req.body;
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "Messages array is required." });
    }

    const apiKey = await getEffectiveGeminiApiKey();
    if (!apiKey) {
      return res.status(200).json({ 
        success: false,
        error: "Gemini API key is not configured. Please add your key in Developer Settings > AI & Copilot to enable Erickson AI Copilot.",
        isConfigured: false
      });
    }

    const { participants, transactions, settings } = await fetchProjectData();
    const context = assembleContext(participants, transactions, settings);

    const systemInstruction = `You are Erickson Coaching India's Portal AI Assistant. Your task is to analyze the program's data and answer questions accurately.

STRICT GUIDELINES:
1. You must ONLY use the provided data about the program, participants, budget, and transactions to answer queries.
2. If the user asks about something outside of this data (e.g. general web knowledge, generic programming or marketing advice, unrelated topics, or other programs), politely but professionally inform them that you are only authorized to discuss the Erickson Coaching India Portal, cohorts, financials, and participant insights based on your database context.
3. Keep answers concise, highly structured, professional, and factual. Use tables or lists where helpful!
4. Represent all financial figures in Indian Rupees (INR) exactly as they are recorded in the database.
5. If the user asks for insights, provide actionable metrics: ROI on ad spend channels, collection percentage, cohort enrollment velocity, demographic hot spots, partner performances, etc.
6. NEVER fabricate or assume data that is not explicitly present in the data context.
7. Avoid exposing internal software database code configurations or variables in discussion unless specifically asked by developers.
8. Maintain Erickson International's professional, customer-focused, and supportive coaching tone.
9. You have access to the exact live database metrics below. Read them carefully and do math if needed.

LIVE DATABASE DATA CONTEXT:
${context}
`;

    const aiInstance = await getGenAI();

    // Convert messages to expected Gemini format { role: 'user' | 'model', parts: [{ text: content }] }
    const formattedContents = messages.map((m: any) => {
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content || "" }]
      };
    });

      const modelsToTry = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"];
      let response: any = null;
      let usedModel = "gemini-3.8-flash";
      let lastErr: any = null;

      for (const m of modelsToTry) {
        try {
          response = await aiInstance.models.generateContent({
            model: m,
            contents: formattedContents,
            config: {
              systemInstruction: systemInstruction,
            }
          });
          usedModel = m;
          break;
        } catch (e: any) {
          lastErr = e;
          console.warn(`Chat model ${m} attempt failed:`, e.message);
        }
      }

      if (!response) {
        throw lastErr || new Error("Failed to generate response from Gemini.");
      }

      res.json({
        success: true,
        isConfigured: true,
        model: usedModel,
        reply: response.text
      });
    } catch (err: any) {
      console.error("AI Chat Endpoint Error:", err);
      res.status(500).json({ error: "AI Chat Assistant failed to answer: " + err.message });
    }
  });

  // Endpoints for Developer Mode: AI Configuration & Live Testing
  app.get("/api/ai/status", async (req, res) => {
    try {
      const effectiveKey = await getEffectiveGeminiApiKey();
      const isConfigured = Boolean(effectiveKey);
      let source = "none";
      let maskedKey = "";
      if (effectiveKey) {
        source = customGeminiApiKey ? "database" : (process.env.GEMINI_API_KEY ? "env" : "database");
        maskedKey = effectiveKey.length > 8 
          ? `${effectiveKey.substring(0, 6)}...${effectiveKey.slice(-4)}`
          : "******";
      }
      res.json({
        isConfigured,
        source,
        maskedKey,
        model: "gemini-3.8-flash"
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/ai/test-key", async (req, res) => {
    try {
      const { apiKey } = req.body;
      const keyToTest = (apiKey && typeof apiKey === "string" && apiKey.trim()) 
        ? apiKey.trim() 
        : await getEffectiveGeminiApiKey();
      
      if (!keyToTest) {
        return res.status(400).json({ success: false, error: "No Gemini API key provided or configured to test." });
      }

      const testGenAI = new GoogleGenAI({
        apiKey: keyToTest,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const startTime = Date.now();
      const modelsToTry = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"];
      let testRes: any = null;
      let usedModel = "gemini-3.8-flash";
      let lastErr: any = null;

      for (const m of modelsToTry) {
        try {
          testRes = await testGenAI.models.generateContent({
            model: m,
            contents: "Respond with only the single word: CONNECTED",
          });
          usedModel = m;
          break;
        } catch (e: any) {
          lastErr = e;
          console.warn(`Model ${m} test attempt failed:`, e.message);
        }
      }

      if (!testRes) {
        throw lastErr || new Error("Failed to communicate with Gemini API.");
      }

      const latencyMs = Date.now() - startTime;

      res.json({
        success: true,
        latencyMs,
        model: usedModel,
        reply: testRes.text?.trim() || "CONNECTED"
      });
    } catch (err: any) {
      console.error("Gemini test connection error:", err);
      res.status(400).json({
        success: false,
        error: err.message || "Failed to communicate with Gemini API using provided key."
      });
    }
  });

app.post("/api/ai/save-key", async (req, res) => {
  try {
    const { apiKey } = req.body;
    const trimmed = (apiKey || "").trim();
    customGeminiApiKey = trimmed || null;
    if (fbDb) {
      await setDoc(doc(fbDb, "settings", "aiConfig"), {
        apiKey: trimmed,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    }
    res.json({ 
      success: true, 
      message: trimmed ? "Gemini API Key saved successfully to project settings!" : "Custom Gemini API Key removed. Now using default environment configuration." 
    });
  } catch (err: any) {
    console.error("Error saving Gemini key:", err);
    res.status(500).json({ error: "Failed to save key: " + err.message });
  }
});

// Heuristic parser for fallback
function fallbackParseParticipant(rawText: string, defaultBatchNumber?: string) {
  const lines = rawText.split("\n").map(l => l.trim()).filter(Boolean);
  const parsed: any = {
    firstName: "",
    lastName: "",
    email: "",
    countryCode: "+91",
    phone: "",
    company: "",
    designation: "",
    gender: "",
    batchNumber: defaultBatchNumber || "",
    city: "",
    industry: "",
    linkedIn: "",
    coachingJourney: "TASC",
    programCategory: "TASC Essentials",
    otherPrograms: "",
    cmm: "",
    tcc: "",
    tlc: "",
    clientPartner: "",
    leadSource: "Direct",
    totalAmount: 160000,
    paymentReceived: 0,
    paymentStatus: "Pending",
    fullAddress: ""
  };

  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch) parsed.email = emailMatch[0].toLowerCase();

  const phoneMatch = rawText.match(/(?:\+?91[\-\s]?)?([6-9]\d{9})/);
  if (phoneMatch) parsed.phone = phoneMatch[1];

  const batchMatch = rawText.match(/batch[\s\-_:]*([A-Za-z0-9]+)/i);
  if (batchMatch) parsed.batchNumber = batchMatch[1];

  for (const line of lines) {
    const lower = line.toLowerCase();
    if ((lower.startsWith("name:") || lower.startsWith("full name:") || lower.startsWith("participant:")) && !parsed.firstName) {
      const val = line.substring(line.indexOf(":") + 1).trim();
      const parts = val.split(" ");
      parsed.firstName = parts[0] || "";
      parsed.lastName = parts.slice(1).join(" ") || "";
    } else if (lower.startsWith("first name:")) {
      parsed.firstName = line.substring(line.indexOf(":") + 1).trim();
    } else if (lower.startsWith("last name:")) {
      parsed.lastName = line.substring(line.indexOf(":") + 1).trim();
    } else if (lower.startsWith("company:") || lower.startsWith("organization:")) {
      parsed.company = line.substring(line.indexOf(":") + 1).trim();
    } else if (lower.startsWith("designation:") || lower.startsWith("role:") || lower.startsWith("title:")) {
      parsed.designation = line.substring(line.indexOf(":") + 1).trim();
    } else if (lower.startsWith("city:") || lower.startsWith("location:")) {
      parsed.city = line.substring(line.indexOf(":") + 1).trim();
    } else if (lower.startsWith("industry:")) {
      parsed.industry = line.substring(line.indexOf(":") + 1).trim();
    } else if (lower.startsWith("gender:")) {
      parsed.gender = line.substring(line.indexOf(":") + 1).trim();
    } else if (lower.startsWith("linkedin:")) {
      parsed.linkedIn = line.substring(line.indexOf(":") + 1).trim();
    } else if (lower.startsWith("program category:") || lower.startsWith("category:")) {
      const val = line.substring(line.indexOf(":") + 1).trim();
      if (val) parsed.programCategory = val;
    } else if (lower.startsWith("total fee:") || lower.startsWith("fee:") || lower.startsWith("amount:")) {
      const num = parseInt(line.replace(/[^0-9]/g, ""), 10);
      if (!isNaN(num) && num > 0) parsed.totalAmount = num;
    } else if (lower.startsWith("paid:") || lower.startsWith("payment received:")) {
      const num = parseInt(line.replace(/[^0-9]/g, ""), 10);
      if (!isNaN(num)) parsed.paymentReceived = num;
    }
  }

  if (!parsed.firstName && lines.length > 0) {
    const firstLineWords = lines[0].split(" ").map(w => w.trim()).filter(Boolean);
    if (firstLineWords.length >= 1 && !firstLineWords[0].includes("@") && !firstLineWords[0].includes("http")) {
      parsed.firstName = firstLineWords[0];
      parsed.lastName = firstLineWords.slice(1).join(" ");
    }
  }

  if (parsed.totalAmount && parsed.paymentReceived) {
    if (parsed.paymentReceived >= parsed.totalAmount) parsed.paymentStatus = "Paid";
    else if (parsed.paymentReceived > 0) parsed.paymentStatus = "Partial";
  }

  return [parsed];
}

// AI Endpoint 3: Convert raw text to structured Participant DB schema
app.post("/api/ai/parse-participant", async (req, res) => {
  try {
    const { rawText, defaultBatchNumber } = req.body;
    if (!rawText || typeof rawText !== "string" || !rawText.trim()) {
      return res.status(400).json({ error: "Please provide raw text or participant details to convert." });
    }

    const apiKey = await getEffectiveGeminiApiKey();
    if (!apiKey) {
      const participants = fallbackParseParticipant(rawText, defaultBatchNumber);
      return res.json({
        success: true,
        source: "heuristic",
        participants,
        summary: `Extracted ${participants.length} participant(s) using pattern matching (Gemini API key not configured).`
      });
    }

    const aiInstance = await getGenAI();
    const prompt = `You are an expert data parsing assistant for Erickson Coaching India's Participant Management System.
Analyze the following raw unstructured text (could be an email, lead details, notes, WhatsApp paste, registration form, etc.) and extract all participant records.

Text to parse:
"""
${rawText.trim()}
"""

Default Batch Number (use if not found in text): "${defaultBatchNumber || ""}"

Requirements:
1. Extract every individual participant mentioned in the text.
2. For each participant, map to this exact database structure:
- firstName: string (Mandatory. Capitalize properly).
- lastName: string (Last name or surname. Capitalize properly, default to empty string if none).
- email: string (Mandatory. Valid email address, lowercased. If not found, leave empty string).
- countryCode: string (e.g. "+91" for India, "+1" for US/Canada. Default "+91" if Indian number or unspecified).
- phone: string (Mobile/phone number with only digits, without country code. E.g. "9876543210").
- company: string (Organization/Employer name).
- designation: string (Job title/role).
- gender: string ("Male", "Female", "Other", or empty string if unknown).
- batchNumber: string (Cohort number, e.g. "65", "Batch 65", or default).
- city: string (City name).
- industry: string (Industry/domain).
- linkedIn: string (LinkedIn URL or profile handle if mentioned).
- coachingJourney: string (e.g. "TASC", "Executive Coaching", "ICF ACC", "PCC").
- programCategory: string (Default "TASC Essentials" unless explicitly specified).
- otherPrograms: string (Any other programs mentioned).
- cmm: string (e.g. "Yes", "No", or specific notes).
- tcc: string (e.g. "Yes", "No", or specific notes).
- tlc: string (e.g. "Yes", "No", or specific notes).
- clientPartner: string (Account manager / partner name if mentioned).
- leadSource: string (e.g. "Website", "LinkedIn", "Referral", "Zoho CRM", "Direct", "Meta Ads").
- totalAmount: number (Course fee in INR as numeric, default 160000 if not specified).
- paymentReceived: number (Amount already received in INR as numeric, default 0).
- paymentStatus: string ("Paid", "Pending", "Partial", "Overdue").
- fullAddress: string (Full street address if available).

Output format:
Respond with ONLY a valid JSON object matching this structure:
{
  "participants": [
    {
      "firstName": "...",
      "lastName": "...",
      "email": "...",
      "countryCode": "+91",
      "phone": "...",
      "company": "...",
      "designation": "...",
      "gender": "...",
      "batchNumber": "...",
      "city": "...",
      "industry": "...",
      "linkedIn": "...",
      "coachingJourney": "...",
      "programCategory": "TASC Essentials",
      "otherPrograms": "...",
      "cmm": "...",
      "tcc": "...",
      "tlc": "...",
      "clientPartner": "...",
      "leadSource": "...",
      "totalAmount": 160000,
      "paymentReceived": 0,
      "paymentStatus": "Pending",
      "fullAddress": "..."
    }
  ],
  "summary": "Brief 1-line summary of what was converted"
}
`;

    const response = await aiInstance.models.generateContent({
      model: "gemini-3.8-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });

    const responseText = response.text || "";
    let parsedData: any = null;
    try {
      parsedData = JSON.parse(responseText);
    } catch (e) {
      const cleaned = responseText.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
      parsedData = JSON.parse(cleaned);
    }

    const participantsList = Array.isArray(parsedData?.participants) ? parsedData.participants : [];
    if (participantsList.length === 0) {
      const fallback = fallbackParseParticipant(rawText, defaultBatchNumber);
      return res.json({
        success: true,
        source: "gemini-fallback",
        participants: fallback,
        summary: "Parsed participant using pattern matching."
      });
    }

    const cleanedParticipants = participantsList.map((p: any) => ({
      firstName: (p.firstName || "").trim(),
      lastName: (p.lastName || "").trim(),
      email: (p.email || "").trim().toLowerCase(),
      countryCode: (p.countryCode || "+91").trim(),
      phone: (p.phone || "").replace(/[^0-9]/g, "").slice(-10),
      company: (p.company || "").trim(),
      designation: (p.designation || "").trim(),
      gender: (p.gender || "").trim(),
      batchNumber: (p.batchNumber || defaultBatchNumber || "").trim(),
      city: (p.city || "").trim(),
      industry: (p.industry || "").trim(),
      linkedIn: (p.linkedIn || "").trim(),
      coachingJourney: (p.coachingJourney || "TASC").trim(),
      programCategory: (p.programCategory || "TASC Essentials").trim() || "TASC Essentials",
      otherPrograms: (p.otherPrograms || "").trim(),
      cmm: (p.cmm || "").trim(),
      tcc: (p.tcc || "").trim(),
      tlc: (p.tlc || "").trim(),
      clientPartner: (p.clientPartner || "").trim(),
      leadSource: (p.leadSource || "Direct").trim(),
      totalAmount: typeof p.totalAmount === "number" ? p.totalAmount : 160000,
      paymentReceived: typeof p.paymentReceived === "number" ? p.paymentReceived : 0,
      paymentStatus: p.paymentStatus || (p.paymentReceived >= (p.totalAmount || 160000) ? "Paid" : p.paymentReceived > 0 ? "Partial" : "Pending"),
      fullAddress: (p.fullAddress || "").trim(),
    }));

    res.json({
      success: true,
      source: "gemini-3.8-flash",
      participants: cleanedParticipants,
      summary: parsedData.summary || `Successfully converted ${cleanedParticipants.length} participant(s) into database structure.`
    });
  } catch (err: any) {
    console.error("AI Parse Participant Error:", err);
    try {
      const fallback = fallbackParseParticipant(req.body.rawText, req.body.defaultBatchNumber);
      res.json({
        success: true,
        source: "error-fallback",
        participants: fallback,
        summary: "Converted participant using fallback parser: " + err.message
      });
    } catch (innerErr) {
      res.status(500).json({ error: "Failed to parse participant: " + err.message });
    }
  }
});

// Zoho CRM Helper Functions
async function resolveZohoConfig(overrides?: any) {
  let clientId = (overrides?.clientId || "").trim();
  let clientSecret = (overrides?.clientSecret || "").trim();
  let region = (overrides?.region || "").trim().toLowerCase();
  let refreshToken = (overrides?.refreshToken || "").trim();
  let source = "request";

  if (!clientId) {
    clientId = (process.env.ZOHO_CLIENT_ID || (process.env as any).Zoho_Client_Id || "").trim();
    source = "env";
  }
  if (!clientSecret) {
    clientSecret = (process.env.ZOHO_CLIENT_SECRET || (process.env as any).Zoho_Client_Secret || "").trim();
  }
  if (!region) {
    region = (process.env.ZOHO_REGION || (process.env as any).Zoho_Region || "").trim().toLowerCase();
  }
  if (!refreshToken) {
    refreshToken = (process.env.ZOHO_REFRESH_TOKEN || (process.env as any).Zoho_Refresh_Token || "").trim();
  }

  if ((!clientId || !refreshToken) && fbDb) {
    try {
      const zohoDoc = await getDoc(doc(fbDb, "settings", "zohoConfig"));
      if (zohoDoc.exists()) {
        const zData = zohoDoc.data();
        if (!clientId && zData.clientId) clientId = zData.clientId.trim();
        if (!clientSecret && zData.clientSecret) clientSecret = zData.clientSecret.trim();
        if (!region && zData.region) region = zData.region.trim().toLowerCase();
        if (!refreshToken && zData.refreshToken) refreshToken = zData.refreshToken.trim();
        source = source === "env" ? "env+firestore" : "firestore";
      }
    } catch (e) {
      console.warn("Could not read zohoConfig from Firestore:", e);
    }
  }

  if (!region) region = "in";

  let accountsDomain = "accounts.zoho.in";
  let apiDomain = "www.zohoapis.in";

  if (region === "com" || region === "us") {
    accountsDomain = "accounts.zoho.com";
    apiDomain = "www.zohoapis.com";
  } else if (region === "eu") {
    accountsDomain = "accounts.zoho.eu";
    apiDomain = "www.zohoapis.eu";
  } else if (region === "au" || region === "com.au") {
    accountsDomain = "accounts.zoho.com.au";
    apiDomain = "www.zohoapis.com.au";
  } else if (region === "ca") {
    accountsDomain = "accounts.zoho.ca";
    apiDomain = "www.zohoapis.ca";
  } else if (region === "cn" || region === "com.cn") {
    accountsDomain = "accounts.zoho.com.cn";
    apiDomain = "www.zohoapis.com.cn";
  }

  return { clientId, clientSecret, region, refreshToken, accountsDomain, apiDomain, source };
}

app.get("/api/zoho/status", async (req, res) => {
  try {
    const config = await resolveZohoConfig();
    res.json({
      isConfigured: !!(config.clientId && config.clientSecret && config.refreshToken),
      clientIdConfigured: !!config.clientId,
      clientIdMasked: config.clientId ? `${config.clientId.substring(0, 10)}...${config.clientId.slice(-4)}` : null,
      clientSecretConfigured: !!config.clientSecret,
      refreshTokenConfigured: !!config.refreshToken,
      refreshTokenMasked: config.refreshToken ? `${config.refreshToken.substring(0, 8)}...${config.refreshToken.slice(-4)}` : null,
      region: config.region,
      accountsDomain: config.accountsDomain,
      apiDomain: config.apiDomain,
      source: config.source
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to get Zoho status: " + err.message });
  }
});

app.post("/api/zoho/test-connection", async (req, res) => {
  try {
    const config = await resolveZohoConfig(req.body);

    if (!config.clientId || !config.clientSecret) {
      return res.status(400).json({
        success: false,
        error: "Missing Zoho Client ID or Client Secret.",
        diagnostics: {
          clientIdConfigured: !!config.clientId,
          clientSecretConfigured: !!config.clientSecret,
          refreshTokenConfigured: !!config.refreshToken,
          region: config.region
        }
      });
    }

    if (!config.refreshToken) {
      return res.status(400).json({
        success: false,
        error: "Zoho Refresh Token is missing. Please provide a valid Zoho Refresh Token.",
        diagnostics: {
          clientIdConfigured: !!config.clientId,
          clientIdMasked: config.clientId ? `${config.clientId.substring(0, 10)}...` : null,
          clientSecretConfigured: !!config.clientSecret,
          refreshTokenConfigured: false,
          region: config.region,
          accountsDomain: config.accountsDomain
        }
      });
    }

    const tokenUrl = `https://${config.accountsDomain}/oauth/v2/token`;
    const tokenParams = new URLSearchParams({
      refresh_token: config.refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token"
    });

    const tokenRes = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenParams.toString()
    });

    const tokenData = await tokenRes.json();

    if (tokenData.error || !tokenData.access_token) {
      return res.status(400).json({
        success: false,
        error: tokenData.error === "invalid_code"
          ? "Invalid or expired Zoho Refresh Token. Please regenerate a refresh token in the Zoho API Console."
          : tokenData.error === "invalid_client"
          ? "Invalid Zoho Client ID or Client Secret for region " + config.region
          : `Zoho OAuth error: ${tokenData.error || "Failed to exchange refresh token"}`,
        rawResponse: tokenData,
        diagnostics: {
          clientIdMasked: `${config.clientId.substring(0, 10)}...`,
          region: config.region,
          accountsDomain: config.accountsDomain,
          tokenUrl
        }
      });
    }

    const accessToken = tokenData.access_token;
    const effectiveApiDomain = tokenData.api_domain 
      ? tokenData.api_domain.replace(/^https?:\/\//, "") 
      : config.apiDomain;

    let orgName = "Zoho CRM Connected";
    let userEmail = "";
    let userName = "";

    try {
      const userRes = await fetch(`https://${effectiveApiDomain}/crm/v3/users?type=CurrentUser`, {
        headers: {
          Authorization: `Zoho-oauthtoken ${accessToken}`
        }
      });
      if (userRes.ok) {
        const userData = await userRes.json();
        if (userData.users && userData.users.length > 0) {
          userName = userData.users[0].full_name || "";
          userEmail = userData.users[0].email || "";
        }
      }
    } catch (apiErr) {
      console.warn("Could not fetch user details from Zoho API:", apiErr);
    }

    try {
      const orgRes = await fetch(`https://${effectiveApiDomain}/crm/v3/org`, {
        headers: {
          Authorization: `Zoho-oauthtoken ${accessToken}`
        }
      });
      if (orgRes.ok) {
        const orgData = await orgRes.json();
        if (orgData.org && orgData.org.length > 0) {
          orgName = orgData.org[0].company_name || orgName;
        }
      }
    } catch (orgErr) {
      console.warn("Could not fetch org details from Zoho API:", orgErr);
    }

    return res.json({
      success: true,
      message: "Successfully connected and authenticated with Zoho CRM!",
      orgName,
      userName,
      userEmail,
      region: config.region,
      apiDomain: effectiveApiDomain,
      accountsDomain: config.accountsDomain,
      tokenType: tokenData.token_type,
      expiresIn: tokenData.expires_in
    });
  } catch (err: any) {
    console.error("Zoho connection test error:", err);
    return res.status(500).json({
      success: false,
      error: "Connection test error: " + err.message
    });
  }
});

app.post("/api/zoho/exchange-code", async (req, res) => {
  try {
    const code = (req.body?.code || "").trim();
    if (!code) {
      return res.status(400).json({ success: false, error: "Authorization code (grant token) is required." });
    }
    const config = await resolveZohoConfig(req.body);
    if (!config.clientId || !config.clientSecret) {
      return res.status(400).json({ success: false, error: "Zoho Client ID or Client Secret is missing." });
    }

    const tokenUrl = `https://${config.accountsDomain}/oauth/v2/token`;
    const tokenParams = new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "authorization_code"
    });

    const tokenRes = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenParams.toString()
    });

    const tokenData = await tokenRes.json();
    if (tokenData.error || !tokenData.access_token) {
      return res.status(400).json({
        success: false,
        error: tokenData.error === "invalid_code"
          ? "The Zoho Grant Code is invalid or has expired (Zoho grant codes expire after 2–10 minutes). Please generate a fresh code in Zoho API Console."
          : `Zoho error: ${tokenData.error || "Failed to exchange code"}`,
        rawResponse: tokenData
      });
    }

    const newRefreshToken = tokenData.refresh_token;

    if (newRefreshToken && fbDb) {
      try {
        await setDoc(doc(fbDb, "settings", "zohoConfig"), {
          clientId: config.clientId,
          clientSecret: config.clientSecret,
          refreshToken: newRefreshToken,
          region: config.region,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (e) {
        console.warn("Failed to auto-save refresh token to Firestore:", e);
      }
    }

    const effectiveApiDomain = tokenData.api_domain 
      ? tokenData.api_domain.replace(/^https?:\/\//, "") 
      : config.apiDomain;

    let orgName = "Zoho CRM Connected";
    let userName = "";
    let userEmail = "";

    try {
      const userRes = await fetch(`https://${effectiveApiDomain}/crm/v3/users?type=CurrentUser`, {
        headers: { Authorization: `Zoho-oauthtoken ${tokenData.access_token}` }
      });
      if (userRes.ok) {
        const uData = await userRes.json();
        if (uData.users && uData.users.length > 0) {
          userName = uData.users[0].full_name || "";
          userEmail = uData.users[0].email || "";
        }
      }
    } catch (_) {}

    try {
      const orgRes = await fetch(`https://${effectiveApiDomain}/crm/v3/org`, {
        headers: { Authorization: `Zoho-oauthtoken ${tokenData.access_token}` }
      });
      if (orgRes.ok) {
        const oData = await orgRes.json();
        if (oData.org && oData.org.length > 0) {
          orgName = oData.org[0].company_name || orgName;
        }
      }
    } catch (_) {}

    return res.json({
      success: true,
      message: "Grant code successfully exchanged for a permanent Refresh Token! Saved to project database.",
      refreshToken: newRefreshToken,
      orgName,
      userName,
      userEmail,
      apiDomain: effectiveApiDomain,
      accountsDomain: config.accountsDomain
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Exchange error: " + err.message });
  }
});


export default app;

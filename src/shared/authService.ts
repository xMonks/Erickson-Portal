import crypto from "crypto";
import type { Express, NextFunction, Request, Response } from "express";

export const SESSION_COOKIE_NAME = "erickson_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthUserRecord {
  username: string;
  passwordHash: string;
  isAdmin: boolean;
  isGlobalUser: boolean;
  allowedViews?: string[];
}

export interface SessionPayload {
  user: string;
  isAdmin: boolean;
  isGlobalUser: boolean;
  allowedViews?: string[];
  iat: number;
  exp: number;
}

// Salted SHA-256 hashes (no plaintext passwords stored in codebase)
const PORTAL_USERS: Record<string, AuthUserRecord> = {
  admin: {
    username: "admin",
    passwordHash: "47d0681f9998c17fcbaa3997b9253e3a34a9032fa3878ca50c0a98c1d34298ae",
    isAdmin: true,
    isGlobalUser: true,
  },
  "marketing@xmonks.com": {
    username: "marketing@xmonks.com",
    passwordHash: "55dcc4a70d4cc3ffbc868c67bcd9d3f9dbfd1fad9357b85ee1cf861ccb25cd1b",
    isAdmin: true,
    isGlobalUser: true,
  },
  Aakib: {
    username: "Aakib",
    passwordHash: "acec002198064e62c527bff85a7119b014c47aac774e04573bf2e66653eaf4d9",
    isAdmin: false,
    isGlobalUser: false,
  },
  Saurav: {
    username: "Saurav",
    passwordHash: "59f2a83bb24c78ac2f2e899f3e72658c7da07f2f1820c633cb9e5bba7624a13e",
    isAdmin: false,
    isGlobalUser: false,
  },
  Rejna: {
    username: "Rejna",
    passwordHash: "199d60f7488af0e92c5755ec8b306fd5130e804bd66c1adac2ca21b648e00d3b",
    isAdmin: false,
    isGlobalUser: false,
  },
  Preeti: {
    username: "Preeti",
    passwordHash: "402e4add32da4ec7d97ec8dc3f4515c951d807603b1c6378749ca16a851b9947",
    isAdmin: false,
    isGlobalUser: false,
  },
  Sheena: {
    username: "Sheena",
    passwordHash: "78bcab913eac529810d6b8528d302217f9538de0c2cff366da0ea674f450d423",
    isAdmin: false,
    isGlobalUser: true,
  },
  sheena: {
    username: "sheena",
    passwordHash: "32ffd79965341d59533aafdccaadb7fce103688faaf2d52c51b3e3e191a53406",
    isAdmin: false,
    isGlobalUser: true,
    allowedViews: ["participants", "journey", "mentoring"],
  },
  savneet: {
    username: "savneet",
    passwordHash: "96e869d893d8b40d327c869e5d08c9d80dd96b24c5a666ee3cf4378bfafee2c7",
    isAdmin: false,
    isGlobalUser: true,
    allowedViews: ["participants", "journey", "mentoring"],
  },
  Vikram: {
    username: "Vikram",
    passwordHash: "465af8a5f6e70747588a226d134b9b766612428ab3211b49ab3c1b55de76810e",
    isAdmin: false,
    isGlobalUser: true,
  },
};

function getSigningKey(): string {
  const rawSecret =
    process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
      ? process.env.SESSION_SECRET
      : process.env.AUTH_HMAC_SECRET ||
        process.env.ZOHO_CLIENT_SECRET ||
        process.env.GOOGLE_CLIENT_SECRET ||
        "erickson_portal_hmac_fallback_key_v1";
  return crypto.createHash("sha256").update(`erickson_hmac:${rawSecret.trim()}`).digest("hex");
}

function hashPassword(username: string, password: string): string {
  return crypto
    .createHash("sha256")
    .update(`erickson_portal_v1:${username}:${password}`)
    .digest("hex");
}

function verifyPasswordHash(username: string, password: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashPassword(username, password), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function signSessionToken(user: AuthUserRecord): string {
  const now = Date.now();
  const payload: SessionPayload = {
    user: user.username,
    isAdmin: user.isAdmin,
    isGlobalUser: user.isGlobalUser,
    ...(user.allowedViews ? { allowedViews: user.allowedViews } : {}),
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningKey())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSigningKey())
    .update(payloadB64)
    .digest("base64url");

  const sigBuf = Buffer.from(sigB64, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed?.user || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    const account = PORTAL_USERS[parsed.user];
    if (!account) return null;
    return {
      user: account.username,
      isAdmin: account.isAdmin,
      isGlobalUser: account.isGlobalUser,
      ...(account.allowedViews ? { allowedViews: account.allowedViews } : {}),
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const map: Record<string, string> = {};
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

export function getSessionFromRequest(req: Request): SessionPayload | null {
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

const ADMIN_ONLY_API_PREFIXES = [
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
  "/journey-reminders/config",
];

export function registerAuthAndSecurityMiddleware(app: Express) {
  app.post("/api/auth/login", (req: Request, res: Response) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    const user = PORTAL_USERS[username];
    if (!user || !verifyPasswordHash(username, password, user.passwordHash)) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    const token = signSessionToken(user);
    const isHttps =
      req.secure || String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";

    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: SESSION_TTL_MS,
    });

    return res.json({
      authenticated: true,
      user: user.username,
      isAdmin: user.isAdmin,
      isGlobalUser: user.isGlobalUser,
      ...(user.allowedViews ? { allowedViews: user.allowedViews } : {}),
    });
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const isHttps =
      req.secure || String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
    });
    return res.json({ success: true });
  });

  app.get("/api/auth/session", (req: Request, res: Response) => {
    const session = getSessionFromRequest(req);
    if (!session) {
      return res.json({ authenticated: false });
    }
    return res.json({
      authenticated: true,
      user: session.user,
      isAdmin: session.isAdmin,
      isGlobalUser: session.isGlobalUser,
      ...(session.allowedViews ? { allowedViews: session.allowedViews } : {}),
    });
  });

  // Protect all /api/* routes (mounted after /api/auth/*)
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    const reqPath = req.path || "/";

    // Auth routes already handled above
    if (reqPath.startsWith("/auth/")) return next();

    // Cron GET /api/journey-reminders/run and Vercel Schedules use their own signed/secret checks
    if (reqPath === "/journey-reminders/run" && req.method === "GET") return next();
    if (reqPath.startsWith("/schedules/")) return next();

    const session = getSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({
        error: "Authentication required. Please sign in to the Erickson Portal.",
      });
    }

    (req as any).portalSession = session;

    const requiresAdmin = ADMIN_ONLY_API_PREFIXES.some((prefix) => reqPath.startsWith(prefix));
    if (requiresAdmin && !session.isAdmin) {
      return res.status(403).json({
        error: "Forbidden: Administrator privileges are required for this action.",
      });
    }

    return next();
  });
}

// Strict Zoho OAuth/API domain allowlist to prevent SSRF via req.body overrides
const ALLOWED_ZOHO_ACCOUNTS_DOMAINS = new Set([
  "accounts.zoho.com",
  "accounts.zoho.in",
  "accounts.zoho.eu",
  "accounts.zoho.com.au",
  "accounts.zoho.jp",
  "accounts.zoho.ca",
  "accounts.zohocloud.ca",
  "accounts.zoho.sa",
  "accounts.zoho.com.cn",
]);

const ALLOWED_ZOHO_API_DOMAINS = new Set([
  "www.zohoapis.com",
  "www.zohoapis.in",
  "www.zohoapis.eu",
  "www.zohoapis.com.au",
  "www.zohoapis.jp",
  "www.zohoapis.ca",
  "www.zohoapis.sa",
  "www.zohoapis.com.cn",
]);

export function sanitizeZohoAccountsDomain(raw: string | undefined, fallback: string): string {
  const clean = (raw || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
  if (!clean) return fallback;
  if (!ALLOWED_ZOHO_ACCOUNTS_DOMAINS.has(clean)) {
    throw new Error(`Invalid Zoho accounts domain "${clean}". Only official Zoho accounts domains are permitted.`);
  }
  return clean;
}

export function sanitizeZohoApiDomain(raw: string | undefined, fallback: string): string {
  const clean = (raw || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
  if (!clean) return fallback;
  if (!ALLOWED_ZOHO_API_DOMAINS.has(clean)) {
    throw new Error(`Invalid Zoho API domain "${clean}". Only official Zoho API domains are permitted.`);
  }
  return clean;
}

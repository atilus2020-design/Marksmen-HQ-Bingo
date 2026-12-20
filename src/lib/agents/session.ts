/**
 * Agent Console password gate (server-side only; imported by Netlify Functions).
 *
 * - The password lives in AGENT_CONSOLE_PASSWORD (Netlify env var). It is compared in
 *   constant time and never sent to the browser.
 * - A successful login sets an HttpOnly, Secure, SameSite=Strict cookie holding
 *   `<expiry>.<nonce>.<hmac>` signed with AGENT_CONSOLE_SESSION_SECRET. No server state.
 * - State-changing requests must also carry `X-Agent-Console: 1` and a same-origin
 *   Origin header (CSRF defence in addition to SameSite=Strict).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const COOKIE = "mhq_agent";
export const SESSION_SECONDS = 60 * 60 * 8; // 8 hours

function secret(): string {
  const s = process.env.AGENT_CONSOLE_SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("AGENT_CONSOLE_SESSION_SECRET must be set (32+ characters).");
  return s;
}

const sha = (s: string) => createHash("sha256").update(s).digest();

/** Constant-time password check (hashing first makes lengths equal). */
export function passwordMatches(given: string): boolean {
  const expected = process.env.AGENT_CONSOLE_PASSWORD;
  if (!expected || expected.length < 12) return false; // console disabled until a strong password is configured
  return timingSafeEqual(sha(given ?? ""), sha(expected));
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function issueToken(now = Date.now()): string {
  const payload = `${Math.floor(now / 1000) + SESSION_SECONDS}.${randomBytes(12).toString("base64url")}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined | null, now = Date.now()): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [exp, nonce, mac] = parts;
  let expected: string;
  try {
    expected = sign(`${exp}.${nonce}`);
  } catch {
    return false;
  }
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  return Number(exp) * 1000 > now;
}

export function sessionCookie(token: string): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`;
}
export const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export function readCookie(req: Request, name = COOKIE): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** Same-origin + custom header check for state-changing requests. */
export function sameOrigin(req: Request): boolean {
  if (req.headers.get("x-agent-console") !== "1") return false;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

/** HMAC for the internal call from agent-chat to the background function. */
export function internalSignature(jobId: string): string {
  return createHmac("sha256", secret()).update(`internal:${jobId}`).digest("base64url");
}
export function verifyInternal(jobId: string, sig: string | null): boolean {
  if (!sig) return false;
  const a = Buffer.from(sig);
  const b = Buffer.from(internalSignature(jobId));
  return a.length === b.length && timingSafeEqual(a, b);
}

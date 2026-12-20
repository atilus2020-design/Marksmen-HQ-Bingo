import type { Config } from "@netlify/functions";
import { guard, json } from "../../src/lib/agents/guard";
import { clearCookie, issueToken, passwordMatches, readCookie, sessionCookie, verifyToken } from "../../src/lib/agents/session";

/** POST: unlock with the console password · GET: am I unlocked? · DELETE: lock. */
export default async (req: Request) => {
  if (req.method === "GET") {
    const denied = await guard(req, { mutating: false, needConsole: false });
    if (denied) return denied;
    return json({ unlocked: verifyToken(readCookie(req)) });
  }
  const denied = await guard(req, { mutating: true, needConsole: false });
  if (denied) return denied;
  if (req.method === "DELETE") return json({ unlocked: false }, 200, { "Set-Cookie": clearCookie });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let password = "";
  try {
    password = String(((await req.json()) as { password?: unknown }).password ?? "").slice(0, 200);
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  if (!passwordMatches(password)) {
    await new Promise((r) => setTimeout(r, 400)); // slow down guessing on top of the platform rate limit
    return json({ error: "Wrong password." }, 401);
  }
  return json({ unlocked: true }, 200, { "Set-Cookie": sessionCookie(issueToken()) });
};

export const config: Config = {
  path: "/api/agent/login",
  method: ["GET", "POST", "DELETE"],
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

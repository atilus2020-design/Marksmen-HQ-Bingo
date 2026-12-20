/**
 * Request guard shared by every Agent Console function. Two independent checks:
 *  1. The caller is signed in to Marksmen HQ (Supabase session cookie) as a GovernMen Admin
 *     or Technical Admin. Role is read from the database, never from the client.
 *  2. The caller unlocked the console with AGENT_CONSOLE_PASSWORD (signed HttpOnly cookie).
 * State-changing calls also need the same-origin + custom-header CSRF check.
 */
import { createServerClient } from "@supabase/ssr";
import { readCookie, sameOrigin, verifyToken } from "./session";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

function parseCookies(req: Request): { name: string; value: string }[] {
  return (req.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => {
      const i = c.indexOf("=");
      return { name: c.slice(0, i), value: decodeURIComponent(c.slice(i + 1)) };
    });
}

export async function appRole(req: Request): Promise<{ profileId: string; role: string } | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  const supabase = createServerClient(url, anon, { cookies: { getAll: () => parseCookies(req), setAll: () => {} } });
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data } = await supabase.from("profiles").select("id, role, active").eq("user_id", u.user.id).maybeSingle();
  if (!data?.active) return null;
  return { profileId: data.id, role: data.role };
}

/** Returns an error Response, or null when the request may proceed. */
export async function guard(req: Request, opts: { mutating: boolean; needConsole?: boolean }): Promise<Response | null> {
  if (opts.mutating && !sameOrigin(req)) return json({ error: "Cross-site request blocked." }, 403);
  const who = await appRole(req);
  if (!who || !["admin", "tech"].includes(who.role)) return json({ error: "Agent Console is for GovernMen and technical admins." }, 403);
  if (opts.needConsole !== false && !verifyToken(readCookie(req))) return json({ error: "Console locked. Enter the console password." }, 401);
  return null;
}

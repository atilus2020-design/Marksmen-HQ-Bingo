import type { Config } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";

/**
 * Scheduled (every 15 min, 30 s limit): emails unsent in-app notifications through Resend,
 * one digest per person. Skips silently when RESEND_API_KEY is not set.
 * Not reachable over HTTP (scheduled functions have no public URL).
 */
const EMAIL_KINDS = new Set([
  "approval_needed", "goal_approved", "goal_returned", "report_due", "behind", "assignment", "help_request",
  "event_proposed", "event_suggested", "event_approved", "event_returned", "event_rejected", "finance_pending", "proposal_decided",
]);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export default async () => {
  const key = process.env.RESEND_API_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !url || !service) return;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.URL ?? "";
  const db = createClient(url, service, { auth: { persistSession: false } });

  const since = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString();
  const { data: rows, error } = await db
    .from("notifications")
    .select("id, recipient_id, kind, title, link, created_at")
    .is("emailed_at", null)
    .is("read_at", null)
    .gte("created_at", since)
    .order("created_at")
    .limit(500);
  if (error || !rows?.length) return;
  const todo = rows.filter((r) => EMAIL_KINDS.has(r.kind));
  const ids = [...new Set(todo.map((r) => r.recipient_id))];
  const { data: people } = await db.from("profiles").select("id, full_name, email, active, is_sample").in("id", ids);

  for (const p of people ?? []) {
    const mine = todo.filter((r) => r.recipient_id === p.id);
    if (!p.email || !p.active || p.is_sample) continue; // never email sample accounts
    const items = mine.map((n) => `<li><a href="${esc(site + (n.link ?? "/notifications"))}">${esc(n.title)}</a></li>`).join("");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM ?? "Marksmen HQ <noreply@example.org>",
        to: [p.email],
        subject: mine.length === 1 ? `Marksmen HQ: ${mine[0].title}` : `Marksmen HQ: ${mine.length} updates for you`,
        html: `<p>Brother ${esc(p.full_name.split(" ")[0])},</p><ul>${items}</ul><p><a href="${esc(site)}/notifications">Open Marksmen HQ</a></p><p style="color:#666;font-size:12px">"Iron sharpeneth iron." Proverbs 27:17</p>`,
      }),
    });
    if (res.ok) await db.from("notifications").update({ emailed_at: new Date().toISOString() }).in("id", mine.map((m) => m.id));
  }
  // Mark non-email kinds (and sample users) as handled so they are not re-scanned.
  const handled = rows.filter((r) => !EMAIL_KINDS.has(r.kind) || (people ?? []).some((p) => p.id === r.recipient_id && (p.is_sample || !p.active || !p.email)));
  if (handled.length) await db.from("notifications").update({ emailed_at: new Date().toISOString() }).in("id", handled.map((h) => h.id));
};

export const config: Config = { schedule: "*/15 * * * *" };

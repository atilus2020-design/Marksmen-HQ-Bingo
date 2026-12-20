import type { Config } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";

/**
 * Fallback for projects without pg_cron: Mondays 13:00 UTC, queue "weekly report due" and
 * "behind schedule" notifications. Enable with REMINDERS_VIA_NETLIFY=true. When pg_cron is
 * available the migration schedules the same job inside Postgres and this stays off.
 */
export default async () => {
  if (process.env.REMINDERS_VIA_NETLIFY !== "true") return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return;
  const db = createClient(url, service, { auth: { persistSession: false } });
  const { error } = await db.rpc("queue_weekly_reminders");
  if (error) console.error("weekly reminders failed", error.message);
};

export const config: Config = { schedule: "0 13 * * 1" };

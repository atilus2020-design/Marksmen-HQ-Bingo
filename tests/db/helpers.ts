import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const URL = process.env.SUPABASE_TEST_URL ?? "";
export const ANON = process.env.SUPABASE_TEST_ANON_KEY ?? "";
export const SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY ?? "";
export const PASSWORD = "Marksmen-Sample-2027!";
export const enabled = Boolean(URL && ANON && SERVICE);

export function anon(): SupabaseClient {
  return createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function service(): SupabaseClient {
  return createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
}

const cache = new Map<string, SupabaseClient>();

/** Sign in a sample user, e.g. as("media.member"). */
export async function as(who: string): Promise<SupabaseClient> {
  const hit = cache.get(who);
  if (hit) return hit;
  const c = anon();
  const { error } = await c.auth.signInWithPassword({ email: `${who}@sample.marksmen.test`, password: PASSWORD });
  if (error) throw new Error(`sign-in failed for ${who}: ${error.message}`);
  cache.set(who, c);
  return c;
}

export async function goalAt(group: string, row: number, col: number): Promise<{ id: string; kind: string; status: string }> {
  const { data, error } = await service()
    .from("goals")
    .select("id, kind, status, boards!inner(groups!inner(short_name))")
    .eq("row", row)
    .eq("col", col)
    .eq("boards.groups.short_name", group)
    .single();
  if (error) throw error;
  return data as unknown as { id: string; kind: string; status: string };
}

export async function groupId(short: string): Promise<string> {
  const { data, error } = await service().from("groups").select("id").eq("short_name", short).single();
  if (error) throw error;
  return data.id;
}

export async function profileId(who: string): Promise<string> {
  const { data, error } = await service().from("profiles").select("id").eq("email", `${who}@sample.marksmen.test`).single();
  if (error) throw error;
  return data.id;
}

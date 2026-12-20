"use server";
import { z } from "zod";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { done, fail, friendly, safeBack } from "@/lib/actions-util";
import { getViewer } from "@/lib/data";
import { parseGoalRows } from "@/lib/import";

const uuid = z.string().uuid();
const opt = (v: FormDataEntryValue | null) => (v === null || v === "" ? undefined : v);

/** Every admin action re-checks the role server-side. RLS checks it again in the database. */
async function adminCtx(form: FormData, allowTech = false) {
  const back = safeBack(form.get("back"), "/admin");
  const viewer = await getViewer();
  if (!viewer) fail("/login", "Please sign in.");
  if (!(viewer.isAdmin || (allowTech && viewer.isTech))) fail(back, "Leadership only.");
  return { back, viewer, supabase: await createClient() };
}

// ------------------------------------------------------------------ users (admin + tech)
// ------------------------------------------------------------------ access codes (admin + tech)
/** New code for a role: random, or the one typed in. Everyone who used the old code must enter the new one. */
export async function changeAccessCode(form: FormData) {
  const { back, supabase } = await adminCtx(form, true);
  const parsed = z
    .object({ id: uuid, code: z.string().trim().max(40).optional() })
    .safeParse({ id: form.get("id"), code: opt(form.get("code")) });
  if (!parsed.success) fail(back, "Invalid code.");
  const { data, error } = await supabase.rpc("set_access_code", { p_id: parsed.data.id, p_code: parsed.data.code ?? null });
  if (error) fail(back, error.code === "23505" ? "That code is already used for another role." : friendly(error));
  done(back, `New code saved: ${formatCode(String(data))}. Share it with the people in that role.`);
}

export async function setAccessCodeActive(form: FormData) {
  const { back, supabase } = await adminCtx(form, true);
  const parsed = z.object({ id: uuid, active: z.enum(["on", "off"]) }).safeParse({ id: form.get("id"), active: form.get("active") });
  if (!parsed.success) fail(back, "Invalid code.");
  const { error } = await supabase.rpc("set_access_code_active", { p_id: parsed.data.id, p_active: parsed.data.active === "on" });
  if (error) fail(back, friendly(error));
  done(back, parsed.data.active === "on" ? "Code turned on." : "Code turned off. Everyone using it has been signed out.");
}

export async function createMissingCodes(form: FormData) {
  const { back, supabase } = await adminCtx(form, true);
  const { data, error } = await supabase.rpc("ensure_access_codes");
  if (error) fail(back, friendly(error));
  done(back, data ? `Created ${data} new code${data === 1 ? "" : "s"}.` : "Every group already has its codes.");
}

function formatCode(c: string): string {
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export async function updateUser(form: FormData) {
  const { back, supabase } = await adminCtx(form, true);
  const parsed = z
    .object({ id: uuid, role: z.enum(["admin", "leader", "member", "tech"]), active: z.enum(["on"]).optional() })
    .safeParse({ id: form.get("id"), role: form.get("role"), active: opt(form.get("active")) });
  if (!parsed.success) fail(back, "Invalid user.");
  const { error } = await supabase.from("profiles").update({ role: parsed.data.role, active: parsed.data.active === "on" }).eq("id", parsed.data.id);
  if (error) fail(back, friendly(error));
  done(back, "User updated.");
}

export async function setMembership(form: FormData) {
  const { back, supabase } = await adminCtx(form, true);
  const parsed = z
    .object({ profile: uuid, group: uuid, mode: z.enum(["member", "leader", "remove"]) })
    .safeParse({ profile: form.get("profile"), group: form.get("group"), mode: form.get("mode") });
  if (!parsed.success) fail(back, "Invalid membership.");
  const { profile, group, mode } = parsed.data;
  const { error } =
    mode === "remove"
      ? await supabase.from("group_memberships").delete().eq("profile_id", profile).eq("group_id", group)
      : await supabase.from("group_memberships").upsert({ profile_id: profile, group_id: group, is_leader: mode === "leader" }, { onConflict: "profile_id,group_id" });
  if (error) fail(back, friendly(error));
  done(back, "Membership saved.");
}

// ------------------------------------------------------------------ groups & boards (admin)
export async function saveGroup(form: FormData) {
  const { back, supabase } = await adminCtx(form);
  const parsed = z
    .object({
      id: uuid.optional(),
      name: z.string().trim().min(2).max(120),
      short_name: z.string().trim().min(2).max(30),
      purpose: z.string().trim().max(500).optional(),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#167DB0"),
      sort_order: z.coerce.number().int().min(0).max(99).default(10),
      categories: z.string().trim().optional(),
    })
    .safeParse(Object.fromEntries([...form.entries()].map(([k, v]) => [k, opt(v)])));
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const { id, categories, ...g } = parsed.data;
  if (id) {
    const { error } = await supabase.from("groups").update(g).eq("id", id);
    if (error) fail(back, friendly(error));
    done(back, "Group saved.");
  }
  const { data, error } = await supabase.from("groups").insert(g).select("id").single();
  if (error) fail(back, friendly(error));
  // Create an empty board for the current year with the given categories.
  const cats = (categories ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const { data: year } = await supabase.from("years").select("id").eq("is_current", true).maybeSingle();
  if (year && cats.length === 5) {
    const { error: bErr } = await supabase.from("boards").insert({ year_id: year.id, group_id: data.id, categories: cats });
    if (bErr) fail(back, friendly(bErr));
  }
  done(back, cats.length === 5 ? "Group and board created. Import or add its goals next." : "Group created. Add 5 categories to create its board.");
}

export async function saveBoardSettings(form: FormData) {
  const { back, supabase } = await adminCtx(form);
  const parsed = z
    .object({ id: uuid, categories: z.string().trim(), free_cells: z.string().trim() })
    .safeParse({ id: form.get("id"), categories: form.get("categories"), free_cells: form.get("free_cells") });
  if (!parsed.success) fail(back, "Invalid board.");
  const cats = parsed.data.categories.split(",").map((s) => s.trim()).filter(Boolean);
  if (cats.length !== 5) fail(back, "A board needs exactly 5 categories.");
  const cells = parsed.data.free_cells.split(/[;\s]+/).filter(Boolean).map((p) => p.split(",").map(Number));
  if (cells.length !== 3 || cells.some((c) => c.length !== 2 || c.some((n) => !(n >= 1 && n <= 5)))) fail(back, "Enter exactly 3 free cells like 3,5 5,3 5,5");
  const { error } = await supabase.from("boards").update({ categories: cats, free_cells: cells }).eq("id", parsed.data.id);
  if (error) fail(back, friendly(error));
  done(back, "Board settings saved.");
}

// ------------------------------------------------------------------ years (admin)
export async function saveYearSettings(form: FormData) {
  const { back, supabase } = await adminCtx(form);
  const parsed = z
    .object({
      id: uuid,
      weekly_target: z.coerce.number().int().min(1).max(52),
      monthly_target: z.coerce.number().int().min(1).max(12),
      on_track_pct: z.coerce.number().int().min(0).max(100),
      attention_pct: z.coerce.number().int().min(0).max(100),
      points_per_goal: z.coerce.number().int().min(0).max(1000),
      points_per_bingo: z.coerce.number().int().min(0).max(1000),
      points_per_log: z.coerce.number().int().min(0).max(1000),
      as_of_override: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      retention_years: z.coerce.number().int().min(1).max(50),
    })
    .refine((v) => v.attention_pct <= v.on_track_pct, { message: "'Needs attention' must be at or below 'On track'" })
    .safeParse(Object.fromEntries([...form.entries()].map(([k, v]) => [k, opt(v)])));
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const { id, as_of_override, ...rest } = parsed.data;
  const { error } = await supabase.from("years").update({ ...rest, as_of_override: as_of_override ?? null }).eq("id", id);
  if (error) fail(back, friendly(error));
  done(back, "Year settings saved.");
}

export async function makeCurrentYear(form: FormData) {
  const { back, supabase } = await adminCtx(form);
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) fail(back, "Invalid year.");
  await supabase.from("years").update({ is_current: false }).eq("is_current", true);
  const { error } = await supabase.from("years").update({ is_current: true }).eq("id", id.data);
  if (error) fail(back, friendly(error));
  done(back, "Current year changed.");
}

export async function createYear(form: FormData) {
  const { back, supabase } = await adminCtx(form);
  const parsed = z
    .object({ from: z.coerce.number().int().min(2000).max(2100), to: z.coerce.number().int().min(2000).max(2100) })
    .refine((v) => v.to !== v.from, "Pick a different year")
    .safeParse({ from: form.get("from"), to: form.get("to") });
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const { error } = await supabase.rpc("create_year_from_template", { p_from: parsed.data.from, p_to: parsed.data.to });
  if (error) fail(back, friendly(error));
  done(back, `${parsed.data.to} boards created from the ${parsed.data.from} template. Progress starts fresh.`);
}

export async function clearSampleData(form: FormData) {
  const { back, supabase } = await adminCtx(form);
  if (form.get("confirm") !== "CLEAR") fail(back, "Type CLEAR to confirm.");
  const { data, error } = await supabase.rpc("clear_sample_data");
  if (error) fail(back, friendly(error));
  done(back, `Sample data cleared (${(data as { removed_users: number }).removed_users} sample users removed).`);
}

export async function awardBadge(form: FormData) {
  const { back, viewer, supabase } = await adminCtx(form);
  const parsed = z
    .object({ badge: uuid, group: uuid, year: uuid, note: z.string().trim().max(500).optional() })
    .safeParse({ badge: form.get("badge"), group: form.get("group"), year: form.get("year"), note: opt(form.get("note")) });
  if (!parsed.success) fail(back, "Invalid award.");
  const { error } = await supabase
    .from("badge_awards")
    .insert({ badge_id: parsed.data.badge, group_id: parsed.data.group, year_id: parsed.data.year, note: parsed.data.note ?? null, awarded_by: viewer.profile.id });
  if (error) fail(back, friendly(error));
  done(back, "Badge awarded!");
}

// ------------------------------------------------------------------ Excel import (admin)
export async function importGoals(form: FormData) {
  const { back, supabase } = await adminCtx(form);
  const yearId = uuid.safeParse(form.get("year"));
  const file = form.get("file");
  if (!yearId.success || !(file instanceof File) || file.size === 0) fail(back, "Choose a year and an .xlsx file.");
  if (file.size > 5 * 1024 * 1024 || !file.name.toLowerCase().endsWith(".xlsx")) fail(back, "Upload an .xlsx file under 5 MB.");
  const replace = form.get("replace") === "on";

  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ArrayBuffer);
  } catch {
    fail(back, "That file could not be read as an Excel workbook.");
  }
  const sheet = wb.getWorksheet("Goals") ?? wb.worksheets[0];
  if (!sheet) fail(back, "The workbook has no sheets.");
  const rows: unknown[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const vals = row.values as unknown[];
    rows.push(vals.slice(1));
  });

  const { data: year } = await supabase.from("years").select("id, year").eq("id", yearId.data).single();
  if (!year) fail(back, "Year not found.");
  const { goals, errors } = parseGoalRows(rows, year.year);
  if (errors.length) fail(back, `Nothing imported. Fix these first: ${errors.slice(0, 5).join(" · ")}${errors.length > 5 ? " …" : ""}`);

  const [{ data: groups }, { data: boards }] = await Promise.all([
    supabase.from("groups").select("id, name, short_name"),
    supabase.from("boards").select("id, group_id, categories").eq("year_id", year.id),
  ]);
  const findBoard = (g: string) => {
    const grp = (groups ?? []).find((x) => x.short_name.toLowerCase() === g.toLowerCase() || x.name.toLowerCase() === g.toLowerCase());
    return grp ? (boards ?? []).find((b) => b.group_id === grp.id) : undefined;
  };
  const missing = [...new Set(goals.filter((g) => !findBoard(g.group)).map((g) => g.group))];
  if (missing.length) fail(back, `No ${year.year} board for: ${missing.join(", ")}. Create the group/board first.`);

  let imported = 0;
  for (const g of goals) {
    const board = findBoard(g.group)!;
    const { data: existing } = await supabase.from("goals").select("id, status").eq("board_id", board.id).eq("row", g.row).eq("col", g.col).maybeSingle();
    if (existing && !replace) continue;
    const payload = {
      board_id: board.id,
      row: g.row,
      col: g.col,
      category: g.category ?? board.categories[g.col - 1],
      timeline: g.timeline,
      title: g.title,
      description: g.description ?? null,
      why_it_matters: g.why_it_matters ?? null,
      kind: g.kind,
      target: g.target ?? null,
      unit: g.unit ?? null,
      deadline: g.deadline ?? null,
      completion_requirements: g.completion_requirements ?? null,
      evidence_types: g.evidence_types,
      sensitive: g.sensitive,
    };
    const { data: saved, error } = await supabase.from("goals").upsert(payload, { onConflict: "board_id,row,col" }).select("id").single();
    if (error) fail(back, `Stopped after ${imported} goals: ${friendly(error)}`);
    if (g.kind === "checklist") {
      await supabase.from("goal_milestones").delete().eq("goal_id", saved.id);
      await supabase.from("goal_milestones").insert(g.milestones.map((label, i) => ({ goal_id: saved.id, label, position: i + 1 })));
    }
    imported++;
  }
  done(back, `Imported ${imported} goals${replace ? "" : " (existing squares kept)"}.`);
}

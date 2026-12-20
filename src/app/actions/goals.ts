"use server";
import { z } from "zod";
import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";
import { done, fail, friendly, safeBack } from "@/lib/actions-util";
import { asOfFor, getViewer, getYears } from "@/lib/data";
import { currentPeriod } from "@/lib/bingo/calc";

const uuid = z.string().uuid();

async function ctx(form: FormData) {
  const back = safeBack(form.get("back"));
  const viewer = await getViewer();
  if (!viewer) fail("/login", "Please sign in.");
  if (viewer.isTech) fail(back, "Technical admins cannot record ministry progress.");
  const supabase = await createClient();
  return { back, viewer, supabase };
}

async function goalYear(supabase: Awaited<ReturnType<typeof createClient>>, goalId: string) {
  const { data } = await supabase.from("goals").select("id, kind, status, board_id, boards!inner(year_id)").eq("id", goalId).single();
  if (!data) return null;
  const years = await getYears();
  const year = years.find((y) => y.id === (data.boards as unknown as { year_id: string }).year_id);
  return { goal: data, year };
}

/** Tap a week/month: log it, or undo if already logged. One period never completes the square. */
export async function togglePeriod(form: FormData) {
  const { back, viewer, supabase } = await ctx(form);
  const parsed = z.object({ goal: uuid, period: z.coerce.number().int().min(1).max(52), note: z.string().max(1000).optional(), attendance: z.coerce.number().int().min(0).max(10000).optional() })
    .safeParse({ goal: form.get("goal"), period: form.get("period"), note: form.get("note") || undefined, attendance: form.get("attendance") || undefined });
  if (!parsed.success) fail(back, "Invalid period.");
  const { goal, period, note, attendance } = parsed.data;
  const info = await goalYear(supabase, goal);
  if (!info?.year) fail(back, "Goal not found.");
  const kind = info.goal.kind as "weekly" | "monthly";
  if (kind !== "weekly" && kind !== "monthly") fail(back, "Only weekly or monthly goals are logged by period.");
  if (period > currentPeriod(kind, info.year.year, asOfFor(info.year))) fail(back, "You can't log a future period yet.");

  const { data: existing } = await supabase.from("goal_period_logs").select("id").eq("goal_id", goal).eq("period", period).maybeSingle();
  if (existing) {
    const { error } = await supabase.from("goal_period_logs").delete().eq("id", existing.id);
    if (error) fail(back, friendly(error));
    done(back, `${kind === "weekly" ? "Week" : "Month"} ${period} undone.`);
  }
  const { error } = await supabase
    .from("goal_period_logs")
    .insert({ goal_id: goal, period, logged_by: viewer.profile.id, note: note ?? null, attendance: attendance ?? null });
  if (error) fail(back, friendly(error));
  done(back, `${kind === "weekly" ? "Week" : "Month"} ${period} logged. Keep the streak alive!`);
}

export async function toggleMilestone(form: FormData) {
  const { back, supabase } = await ctx(form);
  const parsed = z.object({ id: uuid, done: z.enum(["true", "false"]) }).safeParse({ id: form.get("id"), done: form.get("done") });
  if (!parsed.success) fail(back, "Invalid milestone.");
  const { data, error } = await supabase.from("goal_milestones").update({ done: parsed.data.done === "true" }).eq("id", parsed.data.id).select();
  if (error || !data?.length) fail(back, friendly(error ?? { code: "42501" }));
  done(back, parsed.data.done === "true" ? "Milestone checked off." : "Milestone unchecked.");
}

export async function addCounterEntry(form: FormData) {
  const { back, viewer, supabase } = await ctx(form);
  const parsed = z
    .object({ goal: uuid, amount: z.coerce.number().refine((n) => n !== 0 && Math.abs(n) <= 1_000_000, "Enter an amount"), note: z.string().trim().max(1000).optional() })
    .safeParse({ goal: form.get("goal"), amount: form.get("amount"), note: form.get("note") || undefined });
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const { error } = await supabase
    .from("goal_counter_entries")
    .insert({ goal_id: parsed.data.goal, amount: parsed.data.amount, note: parsed.data.note ?? null, by: viewer.profile.id });
  if (error) fail(back, friendly(error));
  done(back, `Added ${parsed.data.amount}.`);
}

export async function addComment(form: FormData) {
  const { back, viewer, supabase } = await ctx(form);
  const parsed = z.object({ goal: uuid, body: z.string().trim().min(1, "Write a comment").max(2000) }).safeParse({ goal: form.get("goal"), body: form.get("body") });
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const { error } = await supabase.from("comments").insert({ goal_id: parsed.data.goal, body: parsed.data.body, author_id: viewer.profile.id });
  if (error) fail(back, friendly(error));
  done(back, "Comment posted.");
}

export async function volunteer(form: FormData) {
  const { back, viewer, supabase } = await ctx(form);
  const goal = uuid.safeParse(form.get("goal"));
  if (!goal.success) fail(back, "Invalid goal.");
  if (form.get("leave") === "1") {
    const { error } = await supabase.from("goal_volunteers").delete().eq("goal_id", goal.data).eq("profile_id", viewer.profile.id);
    if (error) fail(back, friendly(error));
    done(back, "You stepped back from this goal.");
  }
  const { error } = await supabase.from("goal_volunteers").insert({ goal_id: goal.data, profile_id: viewer.profile.id });
  if (error) fail(back, friendly(error));
  done(back, "You stepped up! Thanks, brother.");
}

export async function assignGoal(form: FormData) {
  const { back, supabase } = await ctx(form);
  const parsed = z.object({ goal: uuid, profile: z.union([uuid, z.literal("")]) }).safeParse({ goal: form.get("goal"), profile: form.get("profile") ?? "" });
  if (!parsed.success) fail(back, "Invalid assignment.");
  const { error } = await supabase.rpc("assign_goal", { p_goal: parsed.data.goal, p_profile: parsed.data.profile || null });
  if (error) fail(back, friendly(error));
  done(back, parsed.data.profile ? "Goal assigned." : "Goal assigned to the team.");
}

export async function submitGoal(form: FormData) {
  const { back, supabase } = await ctx(form);
  const parsed = z.object({ goal: uuid, note: z.string().trim().max(2000).optional() }).safeParse({ goal: form.get("goal"), note: form.get("note") || undefined });
  if (!parsed.success) fail(back, "Invalid request.");
  const { error } = await supabase.rpc("submit_goal", { p_goal: parsed.data.goal, p_note: parsed.data.note ?? null });
  if (error) fail(back, friendly(error));
  done(back, "Submitted for leadership review.");
}

export async function reviewGoal(form: FormData) {
  const { back, supabase } = await ctx(form);
  const parsed = z
    .object({ goal: uuid, decision: z.enum(["approved", "returned"]), note: z.string().trim().max(2000).optional() })
    .safeParse({ goal: form.get("goal"), decision: form.get("decision"), note: form.get("note") || undefined });
  if (!parsed.success) fail(back, "Invalid review.");
  const { error } = await supabase.rpc("review_goal", { p_goal: parsed.data.goal, p_decision: parsed.data.decision, p_note: parsed.data.note ?? null });
  if (error) fail(back, friendly(error));
  done(back, parsed.data.decision === "approved" ? "Approved! The square is now green." : "Returned with your note.");
}

export async function reopenGoal(form: FormData) {
  const { back, supabase } = await ctx(form);
  const parsed = z.object({ goal: uuid, note: z.string().trim().max(2000).optional() }).safeParse({ goal: form.get("goal"), note: form.get("note") || undefined });
  if (!parsed.success) fail(back, "Invalid request.");
  const { error } = await supabase.rpc("reopen_goal", { p_goal: parsed.data.goal, p_note: parsed.data.note ?? null });
  if (error) fail(back, friendly(error));
  done(back, "Goal reopened.");
}

const goalEdit = z.object({
  goal: uuid,
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(4000).optional(),
  why_it_matters: z.string().trim().max(2000).optional(),
  completion_requirements: z.string().trim().max(2000).optional(),
  target: z.coerce.number().positive().max(1_000_000).optional(),
  unit: z.string().trim().max(40).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sensitive: z.enum(["on"]).optional(),
  evidence_types: z.string().trim().max(300).optional(),
});

/** Admins edit official goals directly (RLS: goals_admin_write). */
export async function editGoal(form: FormData) {
  const { back, viewer, supabase } = await ctx(form);
  if (!viewer.isAdmin) fail(back, "Only leadership can edit official goals.");
  const raw = Object.fromEntries([...form.entries()].map(([k, v]) => [k, v === "" ? undefined : v]));
  const parsed = goalEdit.safeParse(raw);
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const v = parsed.data;
  const { error } = await supabase
    .from("goals")
    .update({
      title: v.title,
      description: v.description ?? null,
      why_it_matters: v.why_it_matters ?? null,
      completion_requirements: v.completion_requirements ?? null,
      ...(v.target !== undefined ? { target: v.target } : {}),
      unit: v.unit ?? null,
      ...(v.deadline ? { deadline: v.deadline } : {}),
      sensitive: v.sensitive === "on",
      evidence_types: (v.evidence_types ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    })
    .eq("id", v.goal);
  if (error) fail(back, friendly(error));
  done(back, "Goal updated.");
}

/** Leaders propose changes; leadership decides. */
export async function proposeChange(form: FormData) {
  const { back, viewer, supabase } = await ctx(form);
  const parsed = z
    .object({
      goal: uuid,
      title: z.string().trim().max(200).optional(),
      target: z.coerce.number().positive().optional(),
      deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      reason: z.string().trim().min(5, "Explain why").max(2000),
    })
    .safeParse(Object.fromEntries([...form.entries()].map(([k, v]) => [k, v === "" ? undefined : v])));
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const { goal, reason, ...changes } = parsed.data;
  const clean = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
  if (Object.keys(clean).length === 0) fail(back, "Propose at least one change.");
  const { error } = await supabase.from("goal_change_proposals").insert({ goal_id: goal, proposed_by: viewer.profile.id, changes: clean, reason });
  if (error) fail(back, friendly(error));
  done(back, "Change proposed to leadership.");
}

export async function decideProposal(form: FormData) {
  const { back, supabase } = await ctx(form);
  const parsed = z.object({ id: uuid, accept: z.enum(["1", "0"]) }).safeParse({ id: form.get("id"), accept: form.get("accept") });
  if (!parsed.success) fail(back, "Invalid request.");
  const { error } = await supabase.rpc("decide_change_proposal", { p_id: parsed.data.id, p_accept: parsed.data.accept === "1" });
  if (error) fail(back, friendly(error));
  done(back, parsed.data.accept === "1" ? "Change accepted." : "Change declined.");
}

// ------------------------------------------------------------------ evidence
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const ALLOWED: Record<string, "photo" | "video" | "document"> = {
  "image/jpeg": "photo",
  "image/png": "photo",
  "image/webp": "photo",
  "image/heic": "photo",
  "video/mp4": "video",
  "video/quicktime": "video",
  "application/pdf": "document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "document",
  "text/plain": "document",
};

/**
 * Upload evidence to the PRIVATE bucket. Images are re-encoded (sharp strips all
 * metadata by default, including EXIF GPS location). Size and type are limited here AND
 * by the bucket configuration.
 */
export async function uploadEvidence(form: FormData) {
  const { back, viewer, supabase } = await ctx(form);
  const goal = uuid.safeParse(form.get("goal"));
  const file = form.get("file");
  const note = z.string().trim().max(1000).optional().safeParse(form.get("note") || undefined);
  if (!goal.success || !(file instanceof File) || file.size === 0) fail(back, "Choose a file to upload.");
  const kind = ALLOWED[file.type];
  if (!kind) fail(back, "That file type isn't allowed. Use a photo, video, PDF, Word or Excel file.");
  if (file.size > MAX_BYTES || (kind === "photo" && file.size > MAX_IMAGE_BYTES)) fail(back, "That file is too large.");

  let body: Buffer = Buffer.from(await file.arrayBuffer());
  let mime = file.type;
  let ext = (file.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
  if (kind === "photo") {
    try {
      body = await sharp(body).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
      mime = "image/jpeg";
      ext = "jpg";
    } catch {
      fail(back, "We couldn't process that image. Try a JPEG or PNG.");
    }
  }
  const path = `${goal.data}/${crypto.randomUUID()}.${ext}`;
  const up = await supabase.storage.from("evidence").upload(path, body, { contentType: mime, upsert: false });
  if (up.error) fail(back, "Upload not allowed for this goal.");
  const safeName = file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120);
  const { error } = await supabase.from("evidence").insert({
    goal_id: goal.data,
    storage_path: path,
    file_name: safeName,
    mime,
    size_bytes: body.length,
    kind,
    note: note.success ? note.data ?? null : null,
    uploaded_by: viewer.profile.id,
  });
  if (error) {
    await supabase.storage.from("evidence").remove([path]);
    fail(back, friendly(error));
  }
  done(back, "Evidence uploaded.");
}

export async function deleteEvidence(form: FormData) {
  const { back, supabase } = await ctx(form);
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) fail(back, "Invalid file.");
  const { data, error } = await supabase.from("evidence").delete().eq("id", id.data).select("storage_path");
  if (error || !data?.length) fail(back, friendly(error ?? { code: "42501" }));
  await supabase.storage.from("evidence").remove([data[0].storage_path]);
  done(back, "Evidence removed.");
}

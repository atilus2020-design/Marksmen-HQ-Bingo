"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { done, fail, friendly, safeBack } from "@/lib/actions-util";
import { getViewer } from "@/lib/data";

const uuid = z.string().uuid();
const opt = (v: FormDataEntryValue | null) => (v === null || v === "" ? undefined : v);

async function ctx(form: FormData, fallback = "/") {
  const back = safeBack(form.get("back"), fallback);
  const viewer = await getViewer();
  if (!viewer) fail("/login", "Please sign in.");
  return { back, viewer, supabase: await createClient() };
}

// ------------------------------------------------------------------ weekly reports
export async function submitWeeklyReport(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/reports");
  const parsed = z
    .object({
      group: uuid,
      year: uuid,
      week: z.coerce.number().int().min(1).max(53),
      attendance: z.coerce.number().int().min(0).max(10000).optional(),
      wins: z.string().trim().max(3000).optional(),
      needs_help: z.string().trim().max(3000).optional(),
    })
    .safeParse({
      group: form.get("group"),
      year: form.get("year"),
      week: form.get("week"),
      attendance: opt(form.get("attendance")),
      wins: opt(form.get("wins")),
      needs_help: opt(form.get("needs_help")),
    });
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const v = parsed.data;
  if (!viewer.canLead(v.group)) fail(back, "Only the group's leader can submit its weekly report.");
  const { error } = await supabase.from("weekly_reports").upsert(
    { group_id: v.group, year_id: v.year, week: v.week, attendance: v.attendance ?? null, wins: v.wins ?? null, needs_help: v.needs_help ?? null, submitted_by: viewer.profile.id, at: new Date().toISOString() },
    { onConflict: "group_id,year_id,week" },
  );
  if (error) fail(back, friendly(error));
  done(back, `Week ${v.week} report submitted. Thank you, leader.`);
}

// ------------------------------------------------------------------ events
const eventSchema = z.object({
  group: uuid,
  year: uuid.optional(),
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(4000).optional(),
  purpose: z.string().trim().max(1000).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  time: z.string().trim().max(40).optional(),
  audience: z.string().trim().max(200).optional(),
  est_attendance: z.coerce.number().int().min(0).max(100000).optional(),
  budget: z.coerce.number().min(0).max(1_000_000).optional(),
  funding_plan: z.string().trim().max(1000).optional(),
  volunteers_needed: z.coerce.number().int().min(0).max(1000).optional(),
  materials: z.string().trim().max(2000).optional(),
  marketing_needs: z.string().trim().max(2000).optional(),
  help: z.array(uuid).max(10).default([]),
});

/** Leaders submit proposals; members can only suggest (RLS enforces the same rule). */
export async function createEvent(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/events");
  const raw: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) if (k !== "help" && k !== "back") raw[k] = opt(v);
  raw.help = form.getAll("help").filter((h) => typeof h === "string" && h);
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const v = parsed.data;
  if (viewer.isTech) fail(back, "Technical admins cannot propose events.");
  const status = viewer.canLead(v.group) ? "proposed" : "suggested";
  const { help, group, year, ...fields } = v;
  const { data, error } = await supabase
    .from("events")
    .insert({ ...fields, group_id: group, year_id: year ?? null, status, proposed_by: viewer.profile.id })
    .select("id")
    .single();
  if (error) fail(back, friendly(error));
  if (status === "proposed" && help.length) {
    const { error: hErr } = await supabase.from("event_help_requests").insert(help.filter((h) => h !== group).map((h) => ({ event_id: data.id, group_id: h })));
    if (hErr) fail(back, friendly(hErr));
  }
  done(back, status === "proposed" ? "Event proposal sent to leadership." : "Idea suggested to your group leader.");
}

export async function promoteSuggestion(form: FormData) {
  const { back, supabase } = await ctx(form, "/events");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) fail(back, "Invalid event.");
  const { data, error } = await supabase.from("events").update({ status: "proposed" }).eq("id", id.data).select();
  if (error || !data?.length) fail(back, friendly(error ?? { code: "42501" }));
  done(back, "Suggestion promoted to a proposal.");
}

// Each decision button posts through its own bound action, so the decision never
// depends on the browser reporting which submit button was pressed.
export async function reviewEventAs(decision: string, form: FormData) {
  form.set("decision", decision);
  return reviewEvent(form);
}

export async function reviewEvent(form: FormData) {
  const { back, supabase } = await ctx(form, "/events");
  const parsed = z
    .object({ id: uuid, decision: z.enum(["approved", "rejected", "returned", "completed"]), note: z.string().trim().max(2000).optional() })
    .safeParse({ id: form.get("id"), decision: form.get("decision"), note: opt(form.get("note")) });
  if (!parsed.success) fail(back, "Invalid review.");
  const { error } = await supabase.rpc("review_event", { p_event: parsed.data.id, p_decision: parsed.data.decision, p_note: parsed.data.note ?? null });
  if (error) fail(back, friendly(error));
  done(back, `Event ${parsed.data.decision}.`);
}

// Leadership only (also enforced by the events_delete RLS policy). Limited to approved
// events so a completed event's verified outcome can't be erased here.
export async function removeApprovedEvent(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/events");
  if (!viewer.isAdmin) fail(back, "Only leadership can remove events.");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) fail(back, "Unknown event.");
  const { data, error } = await supabase.from("events").delete().eq("id", id.data).eq("status", "approved").select("id");
  if (error) fail(back, friendly(error));
  if (!data?.length) fail(back, "That event was already removed or is no longer approved.");
  done(back, "Event removed.");
}

export async function recordOutcome(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/events");
  const parsed = z
    .object({
      id: uuid,
      attendance: z.coerce.number().int().min(0).max(100000).optional(),
      amount_spent: z.coerce.number().min(0).max(1_000_000).optional(),
      amount_raised: z.coerce.number().min(0).max(1_000_000).optional(),
      notes: z.string().trim().max(4000).optional(),
    })
    .safeParse({ id: form.get("id"), attendance: opt(form.get("attendance")), amount_spent: opt(form.get("amount_spent")), amount_raised: opt(form.get("amount_raised")), notes: opt(form.get("notes")) });
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const { id, ...v } = parsed.data;
  const { error } = await supabase.from("event_outcomes").upsert({ event_id: id, ...v, submitted_by: viewer.profile.id }, { onConflict: "event_id" });
  if (error) fail(back, friendly(error));
  done(back, "Outcome recorded. Leadership will verify it.");
}

export async function respondHelp(form: FormData) {
  const { back, supabase } = await ctx(form, "/events");
  const parsed = z.object({ id: uuid, accepted: z.enum(["1", "0"]) }).safeParse({ id: form.get("id"), accepted: form.get("accepted") });
  if (!parsed.success) fail(back, "Invalid request.");
  const { data, error } = await supabase.from("event_help_requests").update({ accepted: parsed.data.accepted === "1" }).eq("id", parsed.data.id).select();
  if (error || !data?.length) fail(back, friendly(error ?? { code: "42501" }));
  done(back, parsed.data.accepted === "1" ? "Your group is in. Iron sharpens iron!" : "Response saved.");
}

// ------------------------------------------------------------------ finances
export async function addFinanceEntry(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/finances");
  const parsed = z
    .object({
      group: uuid,
      year: uuid.optional(),
      type: z.enum(["income", "expense"]),
      amount: z.coerce.number().positive().max(1_000_000),
      description: z.string().trim().min(2).max(500),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .safeParse({ group: form.get("group"), year: opt(form.get("year")), type: form.get("type"), amount: form.get("amount"), description: form.get("description"), date: form.get("date") });
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const v = parsed.data;
  if (!viewer.canLead(v.group)) fail(back, "Only the group's leader or leadership can record finances.");
  let receipt_path: string | null = null;
  const file = form.get("receipt");
  if (file instanceof File && file.size > 0) {
    if (file.size > 10 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) fail(back, "Receipts must be a photo or PDF under 10 MB.");
    receipt_path = `${v.group}/${crypto.randomUUID()}.${file.type === "application/pdf" ? "pdf" : "img"}`;
    const up = await supabase.storage.from("receipts").upload(receipt_path, file, { contentType: file.type });
    if (up.error) fail(back, "Receipt upload not allowed.");
  }
  const { error } = await supabase.from("finance_entries").insert({
    group_id: v.group,
    year_id: v.year ?? null,
    type: v.type,
    amount: v.amount,
    description: v.description,
    date: v.date,
    receipt_path,
    created_by: viewer.profile.id,
  });
  if (error) fail(back, friendly(error));
  done(back, viewer.isAdmin ? "Entry recorded and approved." : "Entry recorded — pending leadership approval.");
}

export async function decideFinanceAs(decision: string, form: FormData) {
  form.set("decision", decision);
  return decideFinance(form);
}

export async function decideFinance(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/finances");
  const parsed = z.object({ id: uuid, decision: z.enum(["approved", "rejected"]) }).safeParse({ id: form.get("id"), decision: form.get("decision") });
  if (!parsed.success) fail(back, "Invalid request.");
  const { data, error } = await supabase
    .from("finance_entries")
    .update({ status: parsed.data.decision, approved_by: viewer.profile.id, approved_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .select();
  if (error || !data?.length) fail(back, friendly(error ?? { code: "42501" }));
  done(back, `Entry ${parsed.data.decision}.`);
}

// ------------------------------------------------------------------ notifications, announcements, profile
export async function markAllRead(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/notifications");
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("recipient_id", viewer.profile.id).is("read_at", null);
  done(back, "All caught up.");
}

export async function postAnnouncement(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/");
  const parsed = z
    .object({ title: z.string().trim().min(2).max(200), body: z.string().trim().min(2).max(4000), pinned: z.enum(["on"]).optional() })
    .safeParse({ title: form.get("title"), body: form.get("body"), pinned: opt(form.get("pinned")) });
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const { error } = await supabase.from("announcements").insert({ ...parsed.data, pinned: parsed.data.pinned === "on", author_id: viewer.profile.id });
  if (error) fail(back, friendly(error));
  done(back, "Announcement posted.");
}

// Leadership only (also enforced by the announcements RLS policy). The update and
// delete return the affected row, so a refused or missing row is reported.
export async function setAnnouncementPinned(pinned: boolean, form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/");
  if (!viewer.isAdmin) fail(back, "Only leadership can change announcements.");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) fail(back, "Unknown announcement.");
  const { data, error } = await supabase.from("announcements").update({ pinned }).eq("id", id.data).select("id");
  if (error) fail(back, friendly(error));
  if (!data?.length) fail(back, "That announcement no longer exists.");
  done(back, pinned ? "Announcement pinned." : "Announcement unpinned.");
}

export async function deleteAnnouncement(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/");
  if (!viewer.isAdmin) fail(back, "Only leadership can delete announcements.");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) fail(back, "Unknown announcement.");
  const { data, error } = await supabase.from("announcements").delete().eq("id", id.data).select("id");
  if (error) fail(back, friendly(error));
  if (!data?.length) fail(back, "That announcement no longer exists.");
  done(back, "Announcement deleted.");
}

export async function updateMyProfile(form: FormData) {
  const { back, viewer, supabase } = await ctx(form, "/members");
  const parsed = z
    .object({ full_name: z.string().trim().min(2).max(120), bio: z.string().trim().max(2000).optional(), skills: z.string().trim().max(500).optional() })
    .safeParse({ full_name: form.get("full_name"), bio: opt(form.get("bio")), skills: opt(form.get("skills")) });
  if (!parsed.success) fail(back, parsed.error.issues[0].message);
  const skills = (parsed.data.skills ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20);
  const { error } = await supabase.from("profiles").update({ full_name: parsed.data.full_name, bio: parsed.data.bio ?? null, skills }).eq("id", viewer.profile.id);
  if (error) fail(back, friendly(error));
  done(back, "Profile saved.");
}

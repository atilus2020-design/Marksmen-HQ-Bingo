/**
 * Direct-API permission tests. These talk to a running Supabase (local stack) with
 * the PUBLIC anon key + a signed-in sample user — exactly what an attacker with a
 * browser console could do. RLS and the SECURITY DEFINER RPCs must stop them.
 *
 * Run:  npx supabase db reset && SUPABASE_TEST_URL=... SUPABASE_TEST_ANON_KEY=... SUPABASE_TEST_SERVICE_KEY=... npm run test:db
 */
import { beforeAll, describe, expect, it } from "vitest";
import { anon, as, enabled, goalAt, groupId, profileId, service } from "./helpers";

const d = enabled ? describe : describe.skip;

d("Row Level Security: cross-group isolation (acceptance test 10)", () => {
  let mediaWeekly: string, foodWeekly: string, foodChecklist: string, mediaChecklist: string, foodCounter: string;
  let mediaGroup: string, foodGroup: string, year: string;

  beforeAll(async () => {
    mediaWeekly = (await goalAt("Media", 4, 5)).id; // Engage the audience (no seeded logs)
    foodWeekly = (await goalAt("Food", 4, 5)).id;
    foodChecklist = (await goalAt("Food", 2, 2)).id;
    mediaChecklist = (await goalAt("Media", 2, 5)).id; // 2 interactive campaigns
    foodCounter = (await goalAt("Food", 2, 4)).id;
    mediaGroup = await groupId("Media");
    foodGroup = await groupId("Food");
    year = (await service().from("years").select("id").eq("year", 2027).single()).data!.id;
    // clean leftovers from earlier runs
    const s = service();
    await s.from("goal_period_logs").delete().in("goal_id", [mediaWeekly, foodWeekly]);
    await s.from("goals").update({ status: "active" }).in("id", [mediaChecklist]);
    await s.from("goal_milestones").update({ done: false }).eq("goal_id", mediaChecklist);
    await s.from("weekly_reports").delete().eq("week", 40);
  });

  it("anonymous visitors can read nothing", async () => {
    const { data } = await anon().from("goals").select("id").limit(1);
    expect(data ?? []).toHaveLength(0);
    const fin = await anon().from("finance_entries").select("id");
    expect(fin.data ?? []).toHaveLength(0);
  });

  it("every signed-in member can view every board", async () => {
    const c = await as("food.member");
    const { data } = await c.from("goals").select("id").eq("id", mediaWeekly);
    expect(data).toHaveLength(1);
  });

  it("a member can log progress on his own group's goal", async () => {
    const c = await as("media.member");
    const me = await profileId("media.member");
    const { error } = await c.from("goal_period_logs").insert({ goal_id: mediaWeekly, period: 1, logged_by: me });
    expect(error).toBeNull();
  });

  it("a member CANNOT log progress on another group's goal", async () => {
    const c = await as("media.member");
    const me = await profileId("media.member");
    const { error } = await c.from("goal_period_logs").insert({ goal_id: foodWeekly, period: 1, logged_by: me });
    expect(error?.code).toBe("42501");
  });

  it("a member cannot log on behalf of someone else", async () => {
    const c = await as("media.member");
    const other = await profileId("media.leader");
    const { error } = await c.from("goal_period_logs").insert({ goal_id: mediaWeekly, period: 2, logged_by: other });
    expect(error?.code).toBe("42501");
  });

  it("a member CANNOT tick milestones on another group's goal", async () => {
    const c = await as("media.leader");
    const { data } = await c.from("goal_milestones").update({ done: true }).eq("goal_id", foodChecklist).select();
    expect(data ?? []).toHaveLength(0);
    const check = await service().from("goal_milestones").select("done").eq("goal_id", foodChecklist);
    expect(check.data!.every((m) => !m.done)).toBe(true);
  });

  it("a member CANNOT add counter amounts to another group's goal", async () => {
    const c = await as("media.leader");
    const me = await profileId("media.leader");
    const { error } = await c.from("goal_counter_entries").insert({ goal_id: foodCounter, amount: 5, by: me });
    expect(error?.code).toBe("42501");
  });

  it("nobody but leadership can change a goal directly (status, title)", async () => {
    for (const who of ["media.member", "media.leader", "tech"]) {
      const c = await as(who);
      const { data } = await c.from("goals").update({ status: "approved", title: "hacked" }).eq("id", mediaWeekly).select();
      expect(data ?? []).toHaveLength(0);
    }
    const g = await service().from("goals").select("status,title").eq("id", mediaWeekly).single();
    expect(g.data!.status).toBe("active");
    expect(g.data!.title).not.toBe("hacked");
  });

  it("a leader CANNOT submit another group's goal; a member cannot submit at all", async () => {
    const leader = await as("media.leader");
    const r1 = await leader.rpc("submit_goal", { p_goal: foodChecklist });
    expect(r1.error?.code).toBe("42501");
    const member = await as("media.member");
    const r2 = await member.rpc("submit_goal", { p_goal: mediaChecklist });
    expect(r2.error?.code).toBe("42501");
  });

  it("submit requires the target to be reached", async () => {
    const leader = await as("media.leader");
    const r = await leader.rpc("submit_goal", { p_goal: mediaChecklist });
    expect(r.error?.message).toMatch(/target/i);
  });

  it("leader submits → leadership approves → square is approved (acceptance tests 2–4)", async () => {
    const leader = await as("media.leader");
    const { data: ms } = await leader.from("goal_milestones").update({ done: true }).eq("goal_id", mediaChecklist).select();
    expect(ms!.length).toBeGreaterThan(0);
    const sub = await leader.rpc("submit_goal", { p_goal: mediaChecklist, p_note: "Both campaigns are live" });
    expect(sub.error).toBeNull();
    expect(sub.data.status).toBe("submitted");

    // locked while under review
    const member = await as("media.member");
    const { data: unt } = await member.from("goal_milestones").update({ done: false }).eq("goal_id", mediaChecklist).select();
    expect(unt ?? []).toHaveLength(0);

    // members and leaders cannot approve
    const bad = await leader.rpc("review_goal", { p_goal: mediaChecklist, p_decision: "approved" });
    expect(bad.error?.code).toBe("42501");

    const admin = await as("admin");
    const ret = await admin.rpc("review_goal", { p_goal: mediaChecklist, p_decision: "returned" });
    expect(ret.error?.message).toMatch(/note/i); // returning requires a note

    const ok = await admin.rpc("review_goal", { p_goal: mediaChecklist, p_decision: "approved", p_note: "Well done" });
    expect(ok.error).toBeNull();
    expect(ok.data.status).toBe("approved");

    // leaders are notified
    const notes = await leader.from("notifications").select("kind,title").eq("kind", "goal_approved");
    expect(notes.data!.length).toBeGreaterThan(0);
  });

  it("evidence, comments and logs of another group are not readable", async () => {
    const c = await as("food.member");
    const logs = await c.from("goal_period_logs").select("id").eq("goal_id", mediaWeekly);
    expect(logs.data ?? []).toHaveLength(0);
    const comments = await c.from("comments").select("id").eq("goal_id", (await goalAt("Media", 1, 2)).id);
    expect(comments.data ?? []).toHaveLength(0);
    // anonymous aggregate progress is still available for rendering every board
    const prog = await c.rpc("board_progress", {});
    expect((prog.data as unknown[]).length).toBe(132);
  });

  it("leaders cannot file another group's weekly report", async () => {
    const c = await as("media.leader");
    const me = await profileId("media.leader");
    const bad = await c.from("weekly_reports").insert({ group_id: foodGroup, year_id: year, week: 40, submitted_by: me });
    expect(bad.error?.code).toBe("42501");
    const ok = await c.from("weekly_reports").insert({ group_id: mediaGroup, year_id: year, week: 40, submitted_by: me });
    expect(ok.error).toBeNull();
    const member = await as("media.member");
    const m = await member.from("weekly_reports").insert({ group_id: mediaGroup, year_id: year, week: 41, submitted_by: await profileId("media.member") });
    expect(m.error?.code).toBe("42501");
  });

  it("finances: leader entries are pending, other groups are off-limits, tech sees nothing", async () => {
    const leader = await as("media.leader");
    const me = await profileId("media.leader");
    const own = await leader
      .from("finance_entries")
      .insert({ group_id: mediaGroup, type: "income", amount: 50, description: "test", created_by: me, status: "approved" })
      .select()
      .single();
    expect(own.error).toBeNull();
    expect(own.data.status).toBe("pending"); // cannot self-approve
    const other = await leader
      .from("finance_entries")
      .insert({ group_id: foodGroup, type: "income", amount: 50, description: "x", created_by: me });
    expect(other.error?.code).toBe("42501");
    const foodRows = await leader.from("finance_entries").select("id").eq("group_id", foodGroup);
    expect(foodRows.data ?? []).toHaveLength(0);
    const tech = await as("tech");
    const t = await tech.from("finance_entries").select("id");
    expect(t.data ?? []).toHaveLength(0);
    const approve = await leader.from("finance_entries").update({ status: "approved" }).eq("id", own.data.id).select();
    expect(approve.data ?? []).toHaveLength(0);
    await service().from("finance_entries").delete().eq("id", own.data.id);
  });

  it("tech admin cannot see evidence, logs or individual participation", async () => {
    const tech = await as("tech");
    expect((await tech.from("goal_period_logs").select("id")).data ?? []).toHaveLength(0);
    expect((await tech.from("evidence").select("id")).data ?? []).toHaveLength(0);
    expect((await tech.from("comments").select("id")).data ?? []).toHaveLength(0);
    const part = await tech.rpc("participation_activity", { p_since: "2027-01-01" });
    expect(part.data ?? []).toHaveLength(0);
    // but can view boards and aggregates
    expect(((await tech.from("goals").select("id")).data ?? []).length).toBe(132);
  });

  it("events: members can only suggest; leaders propose; only leadership approves", async () => {
    const member = await as("food.member");
    const mid = await profileId("food.member");
    const bad = await member.from("events").insert({ group_id: foodGroup, name: "x", status: "proposed", proposed_by: mid });
    expect(bad.error?.code).toBe("42501");
    const ok = await member.from("events").insert({ group_id: foodGroup, name: "Idea", status: "suggested", proposed_by: mid }).select().single();
    expect(ok.error).toBeNull();
    const leader = await as("food.leader");
    const lid = await profileId("food.leader");
    const prop = await leader.from("events").insert({ group_id: foodGroup, name: "Plan", status: "proposed", proposed_by: lid }).select().single();
    expect(prop.error).toBeNull();
    const selfApprove = await leader.from("events").update({ status: "approved" }).eq("id", prop.data.id);
    expect(selfApprove.error?.code).toBe("42501");
    const otherLeader = await as("media.leader");
    const cross = await otherLeader.from("events").update({ name: "mine" }).eq("id", prop.data.id).select();
    expect(cross.data ?? []).toHaveLength(0);
    const admin = await as("admin");
    const appr = await admin.rpc("review_event", { p_event: prop.data.id, p_decision: "approved" });
    expect(appr.error).toBeNull();
    // Only leadership can remove an event once it is approved.
    for (const c of [member, leader]) {
      const del = await c.from("events").delete().eq("id", prop.data.id).select();
      expect(del.data ?? []).toHaveLength(0);
    }
    const still = await service().from("events").select("id").eq("id", prop.data.id);
    expect(still.data).toHaveLength(1);

    await service().from("events").delete().in("id", [ok.data.id, prop.data.id]);
  });

  it("no privilege escalation through profiles", async () => {
    const member = await as("media.member");
    const me = await profileId("media.member");
    const r = await member.from("profiles").update({ role: "admin" }).eq("id", me);
    expect(r.error?.code).toBe("42501");
    const ok = await member.from("profiles").update({ bio: "Serving with joy" }).eq("id", me);
    expect(ok.error).toBeNull();
    const tech = await as("tech");
    const t = await tech.from("profiles").update({ role: "admin" }).eq("id", me);
    expect(t.error?.code).toBe("42501");
    const other = await member.from("profiles").update({ bio: "hacked" }).eq("id", await profileId("food.member")).select();
    expect(other.data ?? []).toHaveLength(0);
  });

  it("storage: evidence uploads are confined to your own group's goals", async () => {
    const member = await as("media.member");
    const file = new Blob(["evidence"], { type: "text/plain" });
    const own = await member.storage.from("evidence").upload(`${mediaWeekly}/${crypto.randomUUID()}.txt`, file);
    expect(own.error).toBeNull();
    const cross = await member.storage.from("evidence").upload(`${foodWeekly}/${crypto.randomUUID()}.txt`, file);
    expect(cross.error).not.toBeNull();
    const outsider = await as("food.member");
    const read = await outsider.storage.from("evidence").download(own.data!.path);
    expect(read.error).not.toBeNull();
    const tech = await as("tech");
    expect((await tech.storage.from("evidence").download(own.data!.path)).error).not.toBeNull();
    await service().storage.from("evidence").remove([own.data!.path]);
  });

  it("counter entries roll up into the goal and recurring logs are range-checked", async () => {
    const leader = await as("food.leader");
    const me = await profileId("food.leader");
    const before = (await service().from("goals").select("counter_value").eq("id", foodCounter).single()).data!.counter_value;
    const ins = await leader.from("goal_counter_entries").insert({ goal_id: foodCounter, amount: 3, by: me, note: "cards" }).select().single();
    expect(ins.error).toBeNull();
    const after = (await service().from("goals").select("counter_value").eq("id", foodCounter).single()).data!.counter_value;
    expect(Number(after) - Number(before)).toBe(3);
    await service().from("goal_counter_entries").delete().eq("id", ins.data.id);
    const monthly = (await goalAt("Food", 5, 4)).id;
    const bad = await leader.from("goal_period_logs").insert({ goal_id: monthly, period: 13, logged_by: me });
    expect(bad.error).not.toBeNull();
  });

  it("audit log records who changed what and is admin-only", async () => {
    const admin = await as("admin");
    const { data } = await admin.from("audit_log").select("table_name,action,actor_id").eq("table_name", "goals").limit(5);
    expect((data ?? []).length).toBeGreaterThan(0);
    const leader = await as("media.leader");
    expect((await leader.from("audit_log").select("id")).data ?? []).toHaveLength(0);
  });
});

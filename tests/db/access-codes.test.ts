/**
 * Access-code sign-in: the code decides the role and group, and nobody can read,
 * guess or change codes they should not. Runs against the local Supabase stack.
 */
import { afterAll, describe, expect, it } from "vitest";
import { anon, as, enabled, groupId, service } from "./helpers";

const d = enabled ? describe : describe.skip;

async function codeFor(label: string): Promise<{ id: string; code: string }> {
  const { data, error } = await service().from("access_codes").select("id, code").eq("label", label).single();
  if (error) throw error;
  return data as { id: string; code: string };
}

d("Access codes", () => {
  const ip = `test-${Date.now()}`;
  const created: string[] = [];

  afterAll(async () => {
    const s = service();
    for (const id of created) await s.auth.admin.deleteUser(id);
    await s.from("code_attempts").delete().like("ip_hash", "test-%");
  });

  it("the public cannot check codes or create people directly", async () => {
    const a = anon();
    const r1 = await a.rpc("redeem_access_code", { p_code: "ANYTHING", p_ip_hash: ip });
    expect(r1.error).not.toBeNull();
    const media = await codeFor("Media Member");
    const r2 = await a.rpc("code_identity", { p_code: media.id, p_name: "Intruder" });
    expect(r2.error).not.toBeNull();
    const r3 = await a.from("access_codes").select("code");
    expect(r3.data ?? []).toHaveLength(0);
  });

  it("members and leaders cannot read any code; tech sees all but the Admin code; admin sees all", async () => {
    for (const who of ["media.member", "media.leader"]) {
      const { data } = await (await as(who)).from("access_codes").select("code");
      expect(data ?? [], who).toHaveLength(0);
    }
    const tech = (await (await as("tech")).from("access_codes").select("role")).data ?? [];
    expect(tech.length).toBeGreaterThan(0);
    expect(tech.some((c) => c.role === "admin")).toBe(false);
    const admin = (await (await as("admin")).from("access_codes").select("role")).data ?? [];
    expect(admin.some((c) => c.role === "admin")).toBe(true);
    expect(admin.length).toBe(tech.length + 1);
  });

  it("only leadership can change codes, and tech cannot touch the Admin code", async () => {
    const member = await codeFor("Media Member");
    const adminCode = await codeFor("Admin");
    const r1 = await (await as("media.leader")).rpc("set_access_code", { p_id: member.id, p_code: "HACKED1234" });
    expect(r1.error?.code).toBe("42501");
    const r2 = await (await as("tech")).rpc("set_access_code", { p_id: adminCode.id, p_code: "TECHADMIN1" });
    expect(r2.error?.code).toBe("42501");
    const r3 = await (await as("media.member")).from("access_codes").update({ code: "HACKED1234" }).eq("id", member.id).select();
    expect(r3.data ?? []).toHaveLength(0);
    expect((await codeFor("Media Member")).code).toBe(member.code);
  });

  it("a correct code returns its role; a wrong one returns nothing; dashes and case do not matter", async () => {
    const s = service();
    const media = await codeFor("Media Leader");
    const typed = `${media.code.slice(0, 4).toLowerCase()}-${media.code.slice(4)}`;
    const ok = await s.rpc("redeem_access_code", { p_code: typed, p_ip_hash: ip });
    expect(ok.error).toBeNull();
    expect(ok.data).toEqual([expect.objectContaining({ id: media.id, role: "leader", group_id: await groupId("Media") })]);
    const bad = await s.rpc("redeem_access_code", { p_code: "WRONG000", p_ip_hash: ip });
    expect(bad.data).toEqual([]);
  });

  it("locks a device out after 10 wrong codes in 15 minutes", async () => {
    const s = service();
    const device = `${ip}-burst`;
    for (let i = 0; i < 10; i++) await s.rpc("redeem_access_code", { p_code: `NOPE${i}XYZ`, p_ip_hash: device });
    const right = await codeFor("Food Member");
    const r = await s.rpc("redeem_access_code", { p_code: right.code, p_ip_hash: device });
    expect(r.error?.message).toContain("rate_limited");
  });

  it("a new name becomes its own person with the code's role and group; the same name returns the same person", async () => {
    const s = service();
    const food = await codeFor("Food Member");
    const first = await s.rpc("code_identity", { p_code: food.id, p_name: "  Test   Brother  " });
    expect(first.error).toBeNull();
    const row = (first.data as { user_id: string; created: boolean }[])[0];
    expect(row.created).toBe(true);
    created.push(row.user_id);
    const again = await s.rpc("code_identity", { p_code: food.id, p_name: "test brother" });
    expect((again.data as { user_id: string; created: boolean }[])[0]).toMatchObject({ user_id: row.user_id, created: false });

    const { data: prof } = await s.from("profiles").select("id, full_name, role, access_code_id").eq("user_id", row.user_id).single();
    expect(prof).toMatchObject({ full_name: "Test Brother", role: "member", access_code_id: food.id });
    const { data: ms } = await s.from("group_memberships").select("group_id, is_leader").eq("profile_id", prof!.id);
    expect(ms).toEqual([{ group_id: await groupId("Food"), is_leader: false }]);
  });

  it("the same name under a leader code is a separate person, who leads that group", async () => {
    const s = service();
    const lead = await codeFor("Food Leader");
    const r = await s.rpc("code_identity", { p_code: lead.id, p_name: "Test Brother" });
    const row = (r.data as { user_id: string; created: boolean }[])[0];
    expect(row.created).toBe(true);
    created.push(row.user_id);
    const { data: prof } = await s.from("profiles").select("id, role").eq("user_id", row.user_id).single();
    expect(prof!.role).toBe("leader");
    const { data: ms } = await s.from("group_memberships").select("is_leader").eq("profile_id", prof!.id);
    expect(ms).toEqual([{ is_leader: true }]);
  });

  it("people cannot move themselves to another code", async () => {
    const c = await as("media.member");
    const adminCode = await codeFor("Admin");
    const { data: me } = await c.from("profiles").select("id").eq("email", "media.member@sample.marksmen.test").single();
    const r = await c.from("profiles").update({ access_code_id: adminCode.id }).eq("id", me!.id);
    expect(r.error?.code).toBe("42501");
  });

  it("turning a code off ends access for its people, and turning it on with a new code requires the new code", async () => {
    const s = service();
    const grounds = await codeFor("Grounds Member");
    const member = await as("grounds.member");
    expect((await member.rpc("my_code_ok")).data).toBe(true);

    const admin = await as("admin");
    expect((await admin.rpc("set_access_code_active", { p_id: grounds.id, p_active: false })).error).toBeNull();
    expect((await member.rpc("my_code_ok")).data).toBe(false);
    const off = await s.rpc("redeem_access_code", { p_code: grounds.code, p_ip_hash: ip });
    expect(off.data).toEqual([]);

    expect((await admin.rpc("set_access_code_active", { p_id: grounds.id, p_active: true })).error).toBeNull();
    const fresh = await admin.rpc("set_access_code", { p_id: grounds.id, p_code: null });
    expect(fresh.error).toBeNull();
    expect(String(fresh.data)).toMatch(/^[A-Z2-9]{8}$/);
    expect(String(fresh.data)).not.toBe(grounds.code);
    expect((await s.rpc("redeem_access_code", { p_code: grounds.code, p_ip_hash: ip })).data).toEqual([]);
    expect((await s.rpc("redeem_access_code", { p_code: String(fresh.data), p_ip_hash: ip })).data).toHaveLength(1);
  });
});

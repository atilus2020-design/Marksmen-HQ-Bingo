import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BADGE_META, computedIndividualBadges } from "@/lib/bingo/calc";
import { Flash, PageHeader, StatusChip } from "@/components/ui";
import { fmtDate, getAllMemberships, getGroups, getProfilesMap, getSupabase, getYear, loadMinistry, requireViewer } from "@/lib/data";
import { updateMyProfile } from "@/app/actions/ministry";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const viewer = await requireViewer();
  const [profiles, ms, groups, year] = await Promise.all([getProfilesMap(), getAllMemberships(), getGroups(), getYear()]);
  const p = profiles.get(id);
  if (!p) notFound();
  const mine = ms.filter((m) => m.profile_id === p.id);
  const isSelf = p.id === viewer.profile.id;
  // Participation history: self, own group leader, or admin (spec §5). RLS enforces it too.
  const canSeeParticipation = !viewer.isTech && (isSelf || viewer.isAdmin || mine.some((m) => viewer.leaderOf.includes(m.group_id)));
  const supabase = await getSupabase();
  const boards = year ? await loadMinistry(year.id) : [];
  const goals = boards.flatMap((b) => b.goals.map((g) => ({ g, b })));
  const { data: vol } = await supabase.from("goal_volunteers").select("goal_id").eq("profile_id", p.id);
  const assigned = goals.filter(({ g }) => g.assignee_profile_id === p.id || (vol ?? []).some((v) => v.goal_id === g.id));
  const acts = canSeeParticipation && year ? (((await supabase.rpc("participation_activity", { p_since: `${year.year}-01-01` })).data ?? []) as { profile_id: string; kind: string; at: string }[]).filter((a) => a.profile_id === p.id) : [];
  const badges = computedIndividualBadges({ contributions: acts.length, volunteered: (vol ?? []).length, leadsGroup: mine.some((m) => m.is_leader) });

  return (
    <div className="space-y-5">
      <PageHeader title={p.full_name} subtitle={mine.map((m) => `${groups.find((g) => g.id === m.group_id)?.name}${m.is_leader ? " — Leader" : ""}`).join(" · ") || "Marksmen"} />
      <Flash message={sp.msg} />
      <Flash message={sp.err} tone="red" />
      {badges.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Badges">
          {badges.map((b) => <li key={b} className="chip bg-gold text-navy-900" title={BADGE_META[b].description}>{BADGE_META[b].icon} {BADGE_META[b].name}</li>)}
        </ul>
      )}
      <section className="card space-y-2">
        <h2 className="h2">About</h2>
        <p>{p.bio || <span className="muted">No bio yet.</span>}</p>
        <p className="text-sm"><strong>Skills & talents:</strong> {p.skills.join(", ") || "—"}</p>
      </section>
      {isSelf && (
        <details className="card">
          <summary className="h2 cursor-pointer">Edit my profile</summary>
          <form action={updateMyProfile} className="mt-3 grid gap-3">
            <input type="hidden" name="back" value={`/members/${p.id}`} />
            <div><label className="label" htmlFor="full_name">Name</label><input className="input" id="full_name" name="full_name" defaultValue={p.full_name} required /></div>
            <div><label className="label" htmlFor="skills">Skills & talents (comma separated)</label><input className="input" id="skills" name="skills" defaultValue={p.skills.join(", ")} /></div>
            <div><label className="label" htmlFor="bio">Bio</label><textarea className="input" id="bio" name="bio" rows={3} defaultValue={p.bio ?? ""} /></div>
            <button className="btn-primary justify-self-start">Save</button>
          </form>
        </details>
      )}
      <section className="card">
        <h2 className="h2 mb-2">Assignments</h2>
        <ul className="space-y-1 text-sm">
          {assigned.map(({ g, b }) => (
            <li key={g.id} className="flex flex-wrap items-center gap-2"><Link className="underline" href={`/boards?group=${b.group.short_name}&goal=${g.id}`}>{g.title}</Link><StatusChip status={g.squareStatus} /></li>
          ))}
          {assigned.length === 0 && <li className="muted">No assignments yet.</li>}
        </ul>
      </section>
      {canSeeParticipation && (
        <section className="card">
          <h2 className="h2 mb-2">Participation history ({acts.length})</h2>
          <p className="mb-2 text-xs muted">Visible to {isSelf ? "you" : "this brother"}, his group leader and leadership.</p>
          <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
            {acts.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50).map((a, i) => <li key={i}>{fmtDate(a.at)} · {a.kind}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

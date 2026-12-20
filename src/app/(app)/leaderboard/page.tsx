import type { Metadata } from "next";
import { BADGE_META } from "@/lib/bingo/calc";
import { PageHeader } from "@/components/ui";
import { asOfFor, getProfilesMap, getSupabase, getYear, loadMinistry, requireViewer } from "@/lib/data";

export const metadata: Metadata = { title: "Leaderboard" };

/** Groups compete; individuals appear only for recognition — never ranked. */
export default async function Leaderboard() {
  const viewer = await requireViewer();
  const year = await getYear();
  if (!year) return <PageHeader title="Leaderboard" />;
  const supabase = await getSupabase();
  const boards = (await loadMinistry(year.id)).filter((b) => !b.group.is_leadership);
  const ranked = [...boards].sort((a, b) => b.points - a.points);
  const asOf = asOfFor(year);
  const monthStart = asOf.slice(0, 8) + "01";
  const [{ data: awards }, { data: badges }, profiles, acts] = await Promise.all([
    supabase.from("badge_awards").select("badge_id, group_id, note").eq("year_id", year.id),
    supabase.from("badges").select("id, code"),
    getProfilesMap(),
    viewer.isTech ? Promise.resolve({ data: [] }) : supabase.rpc("participation_activity", { p_since: monthStart }),
  ]);
  const mvp = (gid: string) => {
    const counts = new Map<string, number>();
    for (const a of (acts.data ?? []) as { profile_id: string; group_id: string }[]) if (a.group_id === gid) counts.set(a.profile_id, (counts.get(a.profile_id) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? profiles.get(top[0])?.full_name : null;
  };
  return (
    <div className="space-y-6">
      <PageHeader title="Leaderboard" subtitle={`Group points: ${year.points_per_goal} per approved goal · ${year.points_per_bingo} per bingo · ${year.points_per_log} per recurring log. We rank groups, never a man's spiritual worth.`} />
      <ol className="space-y-3">
        {ranked.map((b, i) => {
          const manual = (awards ?? []).filter((a) => a.group_id === b.group.id).map((a) => (badges ?? []).find((x) => x.id === a.badge_id)?.code).filter(Boolean) as string[];
          const all = [...new Set([...b.badges, ...manual])];
          const name = mvp(b.group.id);
          return (
            <li key={b.group.id} className={`card flex flex-wrap items-center gap-3 ${i === 0 ? "ring-2 ring-gold" : ""}`}>
              <span className={`flex h-12 w-12 items-center justify-center rounded-full font-display text-2xl font-bold ${i === 0 ? "bg-gold text-navy-900" : "bg-navy text-white"}`} aria-label={`Rank ${i + 1}`}>{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold uppercase">{b.group.name}</p>
                <p className="text-sm muted">{b.summary.approved} goals · {b.summary.bingos.length} bingos · {b.recurringLogs} logs</p>
                {all.length > 0 && (
                  <ul className="mt-1 flex flex-wrap gap-1" aria-label="Badges">
                    {all.map((c) => <li key={c} className="chip bg-gold/90 text-navy-900" title={BADGE_META[c as keyof typeof BADGE_META]?.description}>{BADGE_META[c as keyof typeof BADGE_META]?.icon} {BADGE_META[c as keyof typeof BADGE_META]?.name ?? c}</li>)}
                  </ul>
                )}
                {name && <p className="mt-1 text-sm">Monthly MVP (recognition): <strong>{name}</strong></p>}
              </div>
              <span className="font-display text-3xl font-bold">{b.points}<span className="ml-1 text-sm font-normal muted">pts</span></span>
            </li>
          );
        })}
      </ol>
      <section className="card">
        <h2 className="h2 mb-2">Badges</h2>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {Object.entries(BADGE_META).map(([k, b]) => <li key={k}><span aria-hidden="true">{b.icon}</span> <strong>{b.name}</strong> — {b.description}</li>)}
        </ul>
      </section>
    </div>
  );
}

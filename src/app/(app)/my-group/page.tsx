import type { Metadata } from "next";
import Link from "next/link";
import { BingoBoard } from "@/components/BingoBoard";
import { Empty, HealthBadge, PageHeader, Stat, StatusChip } from "@/components/ui";
import { getAllMemberships, getProfilesMap, getYear, loadMinistry, requireViewer } from "@/lib/data";

export const metadata: Metadata = { title: "My Group" };

export default async function MyGroup({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const year = await getYear();
  const boards = year ? await loadMinistry(year.id) : [];
  const mine = boards.filter((b) => viewer.memberOf.includes(b.group.id));
  if (mine.length === 0) return <><PageHeader title="My Group" /><Empty>You're not in a group yet. Ask leadership to add you.</Empty></>;
  const b = mine.find((x) => x.group.short_name === sp.g) ?? mine.find((x) => !x.group.is_leadership) ?? mine[0];
  const [profiles, ms] = await Promise.all([getProfilesMap(), getAllMemberships()]);
  const members = ms.filter((m) => m.group_id === b.group.id);
  const behind = b.goals.filter((g) => g.squareStatus === "behind");

  return (
    <div className="space-y-5">
      <PageHeader title={b.group.name} subtitle={b.group.purpose ?? undefined} actions={<HealthBadge health={b.health} />} />
      {mine.length > 1 && (
        <nav aria-label="Your groups" className="flex flex-wrap gap-1">
          {mine.map((x) => (
            <Link key={x.group.id} href={`/my-group?g=${x.group.short_name}`} aria-current={x.group.id === b.group.id ? "page" : undefined} className={`btn ${x.group.id === b.group.id ? "bg-navy text-white" : "btn-ghost"}`}>{x.group.short_name}</Link>
          ))}
        </nav>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Completed" value={`${b.summary.approved}/22`} />
        <Stat label="Bingos" value={b.summary.bingos.length} />
        <Stat label="Due goals met" value={b.health.pct === null ? "—" : `${b.health.pct}%`} />
        <Stat label="Points" value={b.points} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2 mb-2">Board</h2>
          <BingoBoard data={b} hrefFor={(id) => `/boards?group=${b.group.short_name}&goal=${id}`} />
        </section>
        <div className="space-y-4">
          <section className="card">
            <h2 className="h2 mb-2">Behind schedule</h2>
            {behind.length === 0 ? <p className="text-sm muted">Nothing behind. Keep pressing.</p> : (
              <ul className="space-y-1 text-sm">
                {behind.map((g) => <li key={g.id}><Link className="underline" href={`/boards?group=${b.group.short_name}&goal=${g.id}`}>{g.title}</Link> <StatusChip status={g.squareStatus} /></li>)}
              </ul>
            )}
          </section>
          <section className="card">
            <h2 className="h2 mb-2">Members ({members.length})</h2>
            <ul className="space-y-1 text-sm">
              {members.map((m) => {
                const p = profiles.get(m.profile_id);
                return p ? <li key={m.profile_id}><Link className="underline" href={`/members/${p.id}`}>{p.full_name}</Link>{m.is_leader && <span className="chip ml-2 bg-gold text-navy-900">Leader</span>}</li> : null;
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { elapsedPeriods, participation } from "@/lib/bingo/calc";
import { STATUS_META, TIMELINES, type SquareStatus } from "@/lib/bingo/types";
import { Empty, HealthBadge, PageHeader, StatusChip, Stat } from "@/components/ui";
import { YearPicker } from "@/components/YearPicker";
import { asOfFor, fmtDate, fmtMoney, getAllMemberships, getProfilesMap, getSupabase, getYear, getYears, loadMinistry, requireViewer } from "@/lib/data";

export const metadata: Metadata = { title: "Command Center" };

type SP = Record<string, string | undefined>;

export default async function CommandCenter({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const year = await getYear(sp.year);
  if (!year) return <PageHeader title="Command Center" subtitle="No year set up yet." />;
  const supabase = await getSupabase();
  const all = await loadMinistry(year.id);
  // Leaders/members get a limited version scoped to their groups. Tech admins: aggregates only.
  const scoped = viewer.isAdmin || viewer.isTech ? all : all.filter((b) => viewer.memberOf.includes(b.group.id));
  const asOf = asOfFor(year);
  const since = new Date(Date.parse(asOf) - 30 * 86400000).toISOString();
  const showPeople = !viewer.isTech;

  const [profiles, memberships, activity, reports, finance, events] = await Promise.all([
    getProfilesMap(),
    getAllMemberships(),
    showPeople ? supabase.rpc("participation_activity", { p_since: since }) : Promise.resolve({ data: [] }),
    supabase.from("weekly_reports").select("group_id, week, needs_help, at, submitted_by").eq("year_id", year.id),
    supabase.from("finance_entries").select("group_id, type, amount, status").or(`year_id.eq.${year.id},year_id.is.null`),
    supabase.from("events").select("id, name, group_id, status, date"),
  ]);
  const acts = (activity.data ?? []) as { profile_id: string; group_id: string; kind: string; at: string }[];

  const approved = scoped.reduce((n, b) => n + b.summary.approved, 0);
  const possible = scoped.reduce((n, b) => n + b.summary.totalGoals, 0);
  const bingos = scoped.reduce((n, b) => n + b.summary.bingos.length, 0);
  const behind = scoped.flatMap((b) => b.goals.filter((g) => g.squareStatus === "behind").map((g) => ({ g, b })));
  const fin = (finance.data ?? []) as { group_id: string; type: string; amount: number; status: string }[];
  const net = (gid?: string) =>
    fin.filter((f) => f.status === "approved" && (!gid || f.group_id === gid)).reduce((s, f) => s + (f.type === "income" ? 1 : -1) * Number(f.amount), 0);
  const memberIds = (gid?: string) => [...new Set(memberships.filter((m) => !gid || m.group_id === gid).map((m) => m.profile_id))];
  const scopeIds = new Set(scoped.map((b) => b.group.id));
  const scopedMembers = [...new Set(memberships.filter((m) => scopeIds.has(m.group_id)).map((m) => m.profile_id))];
  const part = participation(scopedMembers, acts.map((a) => ({ profileId: a.profile_id, at: a.at })), asOf);
  const weeksElapsed = elapsedPeriods("weekly", year.year, asOf);
  const rpts = (reports.data ?? []) as { group_id: string; week: number; needs_help: string | null; at: string }[];
  const submitted = scoped.flatMap((b) => b.goals.filter((g) => g.status === "submitted").map((g) => ({ g, b })));
  const proposedEvents = ((events.data ?? []) as { id: string; name: string; group_id: string; status: string; date: string | null }[]).filter((e) => e.status === "proposed");
  const pendingFin = fin.filter((f) => f.status === "pending");
  const ranked = [...scoped].sort((a, b) => (b.health.score ?? -1) - (a.health.score ?? -1));
  const contributors = Object.entries(participation(memberIds(), acts.filter((a) => scopeIds.has(a.group_id)).map((a) => ({ profileId: a.profile_id, at: a.at })), asOf, 90).byProfile)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  // goal explorer
  const statuses = Object.keys(STATUS_META) as SquareStatus[];
  const explorer = scoped
    .filter((b) => !sp.g || b.group.short_name === sp.g)
    .flatMap((b) => b.goals.map((g) => ({ g, b })))
    .filter(({ g }) => (!sp.cat || g.category === sp.cat) && (!sp.tl || g.timeline === sp.tl) && (!sp.st || g.squareStatus === sp.st) && (!sp.m || g.assignee_profile_id === sp.m));
  const categories = [...new Set(scoped.flatMap((b) => b.board.categories))];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Command Center"
        subtitle={viewer.isAdmin ? "Ministry-wide leadership dashboard" : viewer.isTech ? "Aggregate view (technical admin)" : "Your groups at a glance"}
        actions={<YearPicker years={(await getYears()).map((y) => y.year)} current={year.year} path="/command-center" />}
      />

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Goals completed" value={`${approved}/${possible}`} hint={`22 × ${scoped.length} boards`} />
        <Stat label="Annual progress" value={`${possible ? Math.round((approved / possible) * 100) : 0}%`} />
        <Stat label="Bingos" value={bingos} />
        {!viewer.isTech && <Stat label="Net funds" value={fmtMoney(net())} hint="approved entries" />}
        <Stat label="Behind / overdue" value={behind.length} hint="squares" />
        {showPeople && <Stat label="30-day participation" value={`${part.pct}%`} hint={`${part.activeMembers} of ${part.totalMembers} men active`} />}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card" aria-labelledby="pace-h">
          <h2 id="pace-h" className="h2 mb-2">Groups by health <span className="text-xs font-normal normal-case muted">(goals currently due)</span></h2>
          <ol className="space-y-2">
            {ranked.map((b, i) => (
              <li key={b.group.id} className="flex items-center justify-between gap-2">
                <Link className="font-semibold underline" href={`/boards?group=${b.group.short_name}`}>{i + 1}. {b.group.name}</Link>
                <span className="flex items-center gap-2 text-xs">
                  <span className="muted">{b.health.met}/{b.health.due} due met · {b.summary.approved}/22</span>
                  <HealthBadge health={b.health} />
                </span>
              </li>
            ))}
          </ol>
        </section>

        {viewer.isAdmin && (
          <section className="card" aria-labelledby="wait-h">
            <h2 id="wait-h" className="h2 mb-2">Waiting on leadership</h2>
            <ul className="space-y-1 text-sm">
              {submitted.map(({ g, b }) => (
                <li key={g.id}>
                  <Link className="underline" href={`/boards?group=${b.group.short_name}&goal=${g.id}`}>Review: {g.title}</Link> <span className="muted">({b.group.short_name})</span>
                </li>
              ))}
              {proposedEvents.map((e) => (
                <li key={e.id}><Link className="underline" href={`/events?id=${e.id}`}>Event proposal: {e.name}</Link></li>
              ))}
              {pendingFin.length > 0 && <li><Link className="underline" href="/finances">{pendingFin.length} finance entries pending approval</Link></li>}
              {submitted.length + proposedEvents.length + pendingFin.length === 0 && <li className="muted">Nothing waiting. Well done.</li>}
            </ul>
          </section>
        )}

        <section className="card" aria-labelledby="rep-h">
          <h2 id="rep-h" className="h2 mb-2">Weekly report compliance</h2>
          {viewer.isTech ? (
            <p className="text-sm muted">Report details are visible to leadership and group members.</p>
          ) : (
            <table className="table">
              <thead><tr><th scope="col">Group</th><th scope="col">Filed</th><th scope="col">Rate</th></tr></thead>
              <tbody>
                {scoped.map((b) => {
                  const n = new Set(rpts.filter((r) => r.group_id === b.group.id && r.week <= weeksElapsed).map((r) => r.week)).size;
                  const pct = weeksElapsed ? Math.round((n / weeksElapsed) * 100) : 0;
                  return (
                    <tr key={b.group.id}>
                      <td>{b.group.short_name}</td>
                      <td>{n}/{weeksElapsed} weeks</td>
                      <td><span className={`chip ${pct >= 80 ? "tone-green" : pct >= 50 ? "tone-yellow" : "tone-red"}`}>{pct}%</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        {showPeople && (
          <section className="card" aria-labelledby="part-h">
            <h2 id="part-h" className="h2 mb-2">Participation by group <span className="text-xs font-normal normal-case muted">(last 30 days)</span></h2>
            <ul className="space-y-1 text-sm">
              {scoped.map((b) => {
                const p = participation(memberIds(b.group.id), acts.filter((a) => a.group_id === b.group.id).map((a) => ({ profileId: a.profile_id, at: a.at })), asOf);
                return (
                  <li key={b.group.id} className="flex justify-between">
                    <span>{b.group.short_name}</span>
                    <span>{viewer.canLead(b.group.id) ? `${p.activeMembers}/${p.totalMembers} active · ${p.pct}%` : "—"}</span>
                  </li>
                );
              })}
            </ul>
            <h3 className="mt-4 font-semibold">Faithful contributors <span className="text-xs font-normal muted">(recognition, last 90 days)</span></h3>
            {contributors.length === 0 ? (
              <p className="text-sm muted">Contributions you can see will appear here.</p>
            ) : (
              <ul className="mt-1 flex flex-wrap gap-2">
                {contributors.map(([pid]) => (
                  <li key={pid} className="chip bg-gold text-navy-900">🛡️ {profiles.get(pid)?.full_name ?? "Brother"}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        {!viewer.isTech && (
          <section className="card" aria-labelledby="help-h">
            <h2 id="help-h" className="h2 mb-2">Support requests</h2>
            <ul className="space-y-1 text-sm">
              {rpts.filter((r) => r.needs_help && scopeIds.has(r.group_id)).sort((a, b) => b.week - a.week).slice(0, 8).map((r, i) => (
                <li key={i}><strong>{all.find((b) => b.group.id === r.group_id)?.group.short_name}</strong> (wk {r.week}): {r.needs_help}</li>
              ))}
              {!rpts.some((r) => r.needs_help) && <li className="muted">No open requests.</li>}
            </ul>
            <h3 className="mt-4 font-semibold">Funds by group</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {scoped.map((b) => (
                <li key={b.group.id} className="flex justify-between"><span>{b.group.short_name}</span><span>{fmtMoney(net(b.group.id))}</span></li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {behind.length > 0 && (
        <section className="card" aria-labelledby="behind-h">
          <h2 id="behind-h" className="h2 mb-2">Where leadership can help</h2>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {behind.slice(0, 20).map(({ g, b }) => (
              <li key={g.id}><Link className="underline" href={`/boards?group=${b.group.short_name}&goal=${g.id}`}>{g.title}</Link> <span className="muted">· {b.group.short_name} · {g.deadline ? `due ${fmtDate(g.deadline)}` : "below pace"}</span></li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="exp-h">
        <h2 id="exp-h" className="h2 mb-2">Goal explorer</h2>
        <form method="get" className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-6">
          {sp.year && <input type="hidden" name="year" value={sp.year} />}
          <Select name="g" label="Group" value={sp.g} options={scoped.map((b) => [b.group.short_name, b.group.short_name])} />
          <Select name="cat" label="Category" value={sp.cat} options={categories.map((c) => [c, c])} />
          <Select name="tl" label="Timeline" value={sp.tl} options={TIMELINES.map((t) => [t.key, t.label])} />
          <Select name="st" label="Status" value={sp.st} options={statuses.filter((s) => s !== "free").map((s) => [s, STATUS_META[s].label])} />
          {showPeople && <Select name="m" label="Member" value={sp.m} options={[...profiles.values()].filter((p) => scopedMembers.includes(p.id)).map((p) => [p.id, p.full_name])} />}
          <button className="btn-primary self-end">Filter</button>
        </form>
        {explorer.length === 0 ? (
          <Empty>No goals match.</Empty>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Goal explorer results">
            <table className="table">
              <thead><tr><th scope="col">Goal</th><th scope="col">Group</th><th scope="col" className="hidden sm:table-cell">Category</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {explorer.slice(0, 150).map(({ g, b }) => (
                  <tr key={g.id}>
                    <td><Link className="underline" href={`/boards?group=${b.group.short_name}&goal=${g.id}`}>{g.title}</Link></td>
                    <td>{b.group.short_name}</td>
                    <td className="hidden sm:table-cell">{g.category}</td>
                    <td><StatusChip status={g.squareStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Select({ name, label, value, options }: { name: string; label: string; value?: string; options: [string, string][] }) {
  return (
    <div>
      <label className="label" htmlFor={`x-${name}`}>{label}</label>
      <select className="input" id={`x-${name}`} name={name} defaultValue={value ?? ""}>
        <option value="">All</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </div>
  );
}

import Link from "next/link";
import { AnnouncementActions } from "@/components/AnnouncementActions";
import { BingoBoard } from "@/components/BingoBoard";
import { Empty, Flash, HealthBadge, Stat } from "@/components/ui";
import { fmtDate, getSupabase, getYear, loadMinistry, requireViewer } from "@/lib/data";
import { STATUS_META } from "@/lib/bingo/types";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const supabase = await getSupabase();
  const year = await getYear();
  const boards = year ? await loadMinistry(year.id) : [];
  const [{ data: announcements }, { data: notes }] = await Promise.all([
    supabase.from("announcements").select("*").order("pinned", { ascending: false }).order("published_at", { ascending: false }).limit(4),
    supabase.from("notifications").select("*").is("read_at", null).order("created_at", { ascending: false }).limit(5),
  ]);
  const myGoals = boards
    .flatMap((b) => b.goals.map((g) => ({ g, b })))
    .filter(({ g }) => g.assignee_profile_id === viewer.profile.id && g.status !== "approved")
    .slice(0, 5);
  const approved = boards.reduce((n, b) => n + b.summary.approved, 0);
  const total = boards.reduce((n, b) => n + b.summary.totalGoals, 0);
  const bingos = boards.reduce((n, b) => n + b.summary.bingos.length, 0);
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: process.env.APP_TIMEZONE ?? "America/New_York" }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-6">
      <Flash message={sp.denied ? "That page is for leadership only." : sp.err} tone="red" />
      <Flash message={sp.msg} />
      <section>
        <h1 className="h1">
          {greet}, {viewer.profile.full_name.split(" ")[0] || "brother"}
        </h1>
        <p className="muted">Where brotherhood meets accountability.</p>
      </section>

      <section aria-label="Ministry stats" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Goals completed" value={`${approved}/${total}`} hint={`${year?.year ?? ""} · all boards`} />
        <Stat label="Bingos" value={bingos} />
        <Stat label="Groups" value={boards.length} />
        <Stat label="On track" value={boards.filter((b) => b.health.label === "on_track").length} hint="groups, by goals due" />
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2" aria-labelledby="ann-h">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 id="ann-h" className="h2">Announcements</h2>
            {viewer.isAdmin && (
              <Link className="btn-ghost px-3 text-sm" href="/admin?tab=recognition#an">+ Post announcement</Link>
            )}
          </div>
          {(announcements ?? []).length === 0 ? (
            <Empty>No announcements yet.</Empty>
          ) : (
            <ul className="space-y-3">
              {(announcements ?? []).map((a) => (
                <li key={a.id} className="border-l-4 border-gold pl-3">
                  <p className="font-semibold">{a.pinned ? "📌 " : ""}{a.title}</p>
                  <p className="text-sm">{a.body}</p>
                  <p className="text-xs muted">{fmtDate(a.published_at)}</p>
                  {viewer.isAdmin && <AnnouncementActions id={a.id} title={a.title} pinned={a.pinned} back="/" />}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card" aria-labelledby="foryou-h">
          <h2 id="foryou-h" className="h2 mb-2">For you</h2>
          <ul className="space-y-2 text-sm">
            {(notes ?? []).map((n) => (
              <li key={n.id}>
                <Link className="underline" href={n.link ?? "/notifications"}>{n.title}</Link>
              </li>
            ))}
            {myGoals.map(({ g, b }) => (
              <li key={g.id}>
                <Link className="underline" href={`/boards?group=${b.group.short_name}&goal=${g.id}`}>{g.title}</Link>{" "}
                <span className="muted">· {STATUS_META[g.squareStatus].label}</span>
              </li>
            ))}
            {(notes ?? []).length + myGoals.length === 0 && <li className="muted">You're all caught up.</li>}
          </ul>
        </section>
      </div>

      <section aria-labelledby="mini-h">
        <h2 id="mini-h" className="h2 mb-2">All boards</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {boards.map((b) => (
            <li key={b.group.id}>
              <Link href={`/boards?group=${b.group.short_name}`} className="card block hover:ring-2 hover:ring-gold">
                <div className="mb-2 flex items-start justify-between gap-1">
                  <span className="font-display text-sm font-bold uppercase leading-tight">{b.group.short_name}</span>
                  <span className="text-xs font-semibold">{b.summary.approved}/22</span>
                </div>
                <BingoBoard data={b} compact />
                <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
                  <HealthBadge health={b.health} />
                  {b.summary.bingos.length > 0 && <span className="chip bg-gold text-navy-900">🎯 {b.summary.bingos.length}</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

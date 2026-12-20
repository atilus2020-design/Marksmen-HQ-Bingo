import type { Metadata } from "next";
import Link from "next/link";
import { BingoBoard, Legend } from "@/components/BingoBoard";
import { Celebrate } from "@/components/Celebrate";
import { GoalPanel } from "@/components/GoalPanel";
import { Flash, HealthBadge, PageHeader } from "@/components/ui";
import { YearPicker } from "@/components/YearPicker";
import { getYear, getYears, loadMinistry, requireViewer } from "@/lib/data";

export const metadata: Metadata = { title: "Bingo Boards" };

type SP = Record<string, string | undefined>;

export default async function BoardsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const year = await getYear(sp.year);
  if (!year) return <PageHeader title="Bingo Boards" subtitle="No year has been set up yet. Leadership can create one in Admin Settings." />;
  const boards = await loadMinistry(year.id);
  // A goal link from elsewhere (?goal=) selects its board automatically.
  const fromGoal = sp.goal ? boards.find((b) => b.goals.some((g) => g.id === sp.goal)) : undefined;
  const preferred = boards.find((b) => viewer.memberOf.includes(b.group.id) && !b.group.is_leadership) ?? boards[0];
  const selected = fromGoal ?? boards.find((b) => b.group.short_name === sp.group) ?? preferred;
  const years = await getYears();

  const base = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ group: selected?.group.short_name ?? "", ...(sp.year ? { year: sp.year } : {}), ...extra });
    return `/boards?${q.toString()}`;
  };

  return (
    <div>
      <PageHeader
        title="Bingo Boards"
        subtitle={`${year.year} ministry goals. Tap a square for details.`}
        actions={<YearPicker years={years.map((y) => y.year)} current={year.year} path="/boards" extra={{ group: selected?.group.short_name ?? "" }} />}
      />
      <Flash message={sp.msg} />
      <Flash message={sp.err} tone="red" />

      <nav aria-label="Boards" className="mb-4 -mx-1 flex flex-wrap gap-1">
        {boards.map((b) => {
          const active = b.group.id === selected?.group.id;
          return (
            <Link
              key={b.group.id}
              href={`/boards?group=${encodeURIComponent(b.group.short_name)}${sp.year ? `&year=${sp.year}` : ""}`}
              aria-current={active ? "page" : undefined}
              className={`btn px-3 ${active ? "bg-navy text-white shadow-[inset_0_-3px_0_#D4A843]" : "btn-ghost"}`}
            >
              {b.group.short_name}
            </Link>
          );
        })}
      </nav>

      {selected ? (
        <>
          <section className="card mb-4" aria-labelledby="board-title">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="board-title" className="h2">{selected.group.name}</h2>
                {selected.group.purpose && <p className="text-sm muted">{selected.group.purpose}</p>}
              </div>
              <HealthBadge health={selected.health} />
            </div>
            <dl className="mb-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-black/5 p-2 dark:bg-white/5">
                <dt className="text-xs muted">Completed</dt>
                <dd className="font-display text-2xl font-bold">{selected.summary.approved}/{selected.summary.totalGoals}</dd>
              </div>
              <div className="rounded-lg bg-black/5 p-2 dark:bg-white/5">
                <dt className="text-xs muted">Bingos</dt>
                <dd className="font-display text-2xl font-bold text-gold-600">{selected.summary.bingos.length}{selected.summary.blackout ? " ★" : ""}</dd>
              </div>
              <div className="rounded-lg bg-black/5 p-2 dark:bg-white/5">
                <dt className="text-xs muted">Due goals met</dt>
                <dd className="font-display text-2xl font-bold">{selected.health.pct === null ? "—" : `${selected.health.pct}%`}</dd>
              </div>
            </dl>
            <BingoBoard data={selected} hrefFor={(id) => base({ goal: id })} />
            <div className="mt-3">
              <Legend />
            </div>
            {selected.summary.blackout && <p className="mt-3 font-display text-xl uppercase text-gold-600">Blackout! All 22 goals completed.</p>}
          </section>
          <Celebrate boardId={selected.board.id} bingos={selected.summary.bingos.length} approved={selected.summary.approved} />
          {sp.goal && selected.goals.some((g) => g.id === sp.goal) && (
            <GoalPanel goalId={sp.goal} board={selected} viewer={viewer} year={year} back={base({ goal: sp.goal })} closeHref={base()} />
          )}
        </>
      ) : (
        <p>No boards for {year.year} yet.</p>
      )}
    </div>
  );
}

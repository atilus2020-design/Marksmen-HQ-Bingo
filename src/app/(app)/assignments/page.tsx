import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHeader, StatusChip } from "@/components/ui";
import { fmtDate, getSupabase, getYear, loadMinistry, requireViewer, type BoardData, type GoalRow } from "@/lib/data";

export const metadata: Metadata = { title: "My Assignments" };

export default async function AssignmentsPage() {
  const viewer = await requireViewer();
  const year = await getYear();
  const boards = year ? await loadMinistry(year.id) : [];
  const supabase = await getSupabase();
  const { data: vol } = await supabase.from("goal_volunteers").select("goal_id").eq("profile_id", viewer.profile.id);
  const volunteered = new Set((vol ?? []).map((v) => v.goal_id));
  const all = boards.flatMap((b) => b.goals.map((g) => ({ g, b })));
  const mine = all.filter(({ g }) => g.assignee_profile_id === viewer.profile.id || volunteered.has(g.id));
  const current = mine.filter(({ g }) => g.status !== "approved");
  const completed = mine.filter(({ g }) => g.status === "approved");
  const open = all.filter(
    ({ g, b }) => viewer.memberOf.includes(b.group.id) && g.assignee_type === "team" && g.status !== "approved" && !volunteered.has(g.id),
  );

  return (
    <div className="space-y-6">
      <PageHeader title="My Assignments" subtitle="What you're carrying, where you can step up, and what you've finished." />
      <Section title="Current" items={current} empty="No current assignments. Step up on an open goal below!" />
      {!viewer.isTech && <Section title="Open for volunteering" items={open} empty="No open team goals in your groups." />}
      <Section title="Completed" items={completed} empty="Nothing completed yet — your first green square is coming." />
    </div>
  );
}

function Section({ title, items, empty }: { title: string; items: { g: GoalRow; b: BoardData }[]; empty: string }) {
  const id = title.toLowerCase().replace(/\W+/g, "-");
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="h2 mb-2">{title} <span className="muted">({items.length})</span></h2>
      {items.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map(({ g, b }) => (
            <li key={g.id}>
              <Link href={`/boards?group=${encodeURIComponent(b.group.short_name)}&goal=${g.id}`} className="card flex flex-col gap-1 hover:ring-2 hover:ring-gold">
                <span className="text-xs font-semibold uppercase muted">{b.group.short_name} · {g.category}</span>
                <span className="font-semibold">{g.title}</span>
                <span className="flex flex-wrap items-center gap-2 text-xs">
                  <StatusChip status={g.squareStatus} />
                  {g.deadline && <span className="muted">Due {fmtDate(g.deadline)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

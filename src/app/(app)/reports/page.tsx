import type { Metadata } from "next";
import { currentPeriod, elapsedPeriods } from "@/lib/bingo/calc";
import { Flash, PageHeader } from "@/components/ui";
import { YearPicker } from "@/components/YearPicker";
import { asOfFor, getSupabase, getYear, getYears, loadMinistry, requireViewer } from "@/lib/data";
import { submitWeeklyReport } from "@/app/actions/ministry";
import { periodTable } from "@/lib/reporting";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const year = await getYear(sp.year);
  if (!year) return <PageHeader title="Reports" subtitle="No year set up yet." />;
  const supabase = await getSupabase();
  const boards = await loadMinistry(year.id);
  const { data: reports } = await supabase.from("weekly_reports").select("group_id, week, attendance").eq("year_id", year.id);
  const asOf = asOfFor(year);
  const weeks = elapsedPeriods("weekly", year.year, asOf);
  const thisWeek = Math.max(1, Math.min(52, currentPeriod("weekly", year.year, asOf) - 1 || 1));
  const leads = boards.filter((b) => viewer.canLead(b.group.id) && !viewer.isTech);
  const filed = new Set((reports ?? []).map((r) => `${r.group_id}-${r.week}`));
  const visible = viewer.isAdmin || viewer.isTech ? boards : boards.filter((b) => viewer.memberOf.includes(b.group.id));
  const tables = periodTable(boards, year, asOf);
  const q = `year=${year.year}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle={`${year.year} performance. Previous years stay viewable.`}
        actions={
          <>
            <YearPicker years={(await getYears()).map((y) => y.year)} current={year.year} path="/reports" />
            <a className="btn-primary self-end" href={`/api/export/xlsx?${q}`}>Export Excel</a>
            <a className="btn-ghost self-end" href={`/reports/print?${q}`}>Export PDF</a>
          </>
        }
      />
      <Flash message={sp.msg} />
      <Flash message={sp.err} tone="red" />

      {leads.length > 0 && (
        <section className="card" aria-labelledby="submit-h">
          <h2 id="submit-h" className="h2 mb-2">Submit a weekly report</h2>
          <form action={submitWeeklyReport} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="back" value={`/reports?${q}`} />
            <input type="hidden" name="year" value={year.id} />
            <div>
              <label className="label" htmlFor="group">Group</label>
              <select className="input" id="group" name="group">{leads.map((b) => <option key={b.group.id} value={b.group.id}>{b.group.name}</option>)}</select>
            </div>
            <div>
              <label className="label" htmlFor="week">Week</label>
              <input className="input" id="week" name="week" type="number" min={1} max={53} defaultValue={thisWeek} required />
            </div>
            <div>
              <label className="label" htmlFor="attendance">Attendance</label>
              <input className="input" id="attendance" name="attendance" type="number" min={0} inputMode="numeric" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="wins">Wins this week</label>
              <textarea className="input" id="wins" name="wins" rows={2} maxLength={3000} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="needs_help">Where do you need help from leadership?</label>
              <textarea className="input" id="needs_help" name="needs_help" rows={2} maxLength={3000} />
            </div>
            <button className="btn-gold sm:col-span-2 sm:justify-self-start">Submit report</button>
          </form>
        </section>
      )}

      {!viewer.isTech && (
        <section className="card" aria-labelledby="grid-h">
          <h2 id="grid-h" className="h2 mb-2">Weekly compliance</h2>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Weekly compliance grid (scrolls sideways)">
            <table className="text-xs" aria-describedby="grid-note">
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 bg-[var(--card)] pr-2 text-left">Group</th>
                  {Array.from({ length: Math.max(weeks, 1) }, (_, i) => <th key={i} scope="col" className="w-6 text-center font-normal">{i + 1}</th>)}
                </tr>
              </thead>
              <tbody>
                {visible.map((b) => (
                  <tr key={b.group.id}>
                    <th scope="row" className="sticky left-0 bg-[var(--card)] pr-2 text-left font-semibold">{b.group.short_name}</th>
                    {Array.from({ length: Math.max(weeks, 1) }, (_, i) => {
                      const ok = filed.has(`${b.group.id}-${i + 1}`);
                      return <td key={i} className="p-0.5"><span className={`flex h-6 w-6 items-center justify-center rounded ${ok ? "st-completed" : "st-behind"}`} aria-label={`Week ${i + 1}: ${ok ? "filed" : "missing"}`}>{ok ? "✓" : "✗"}</span></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p id="grid-note" className="mt-2 text-xs muted">✓ filed · ✗ missing. Scroll sideways inside the table on small screens.</p>
        </section>
      )}

      {tables.map((t) => (
        <section key={t.title} className="card" aria-label={t.title}>
          <h2 className="h2 mb-2">{t.title}</h2>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${t.title} table`}>
            <table className="table">
              <thead><tr>{t.header.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

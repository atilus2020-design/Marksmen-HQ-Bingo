import type { Metadata } from "next";
import { BingoBoard } from "@/components/BingoBoard";
import { PrintButton } from "@/components/PrintButton";
import { asOfFor, getYear, loadMinistry, requireViewer } from "@/lib/data";
import { periodTable } from "@/lib/reporting";

export const metadata: Metadata = { title: "Printable report" };

/** PDF export via the browser's "Save as PDF" with a print stylesheet (no server PDF engine needed). */
export default async function PrintReport({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireViewer();
  const sp = await searchParams;
  const year = await getYear(sp.year);
  if (!year) return null;
  const boards = await loadMinistry(year.id);
  const asOf = asOfFor(year);
  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm muted">Use “Save as PDF” in the print dialog.</p>
        <PrintButton />
      </div>
      <header>
        <h1 className="h1">Marksmen HQ — {year.year} Ministry Report</h1>
        <p className="muted">As of {asOf}. Marksmen Ministry · The Ark Church of God</p>
      </header>
      {periodTable(boards, year, asOf).map((t) => (
        <section key={t.title} className="card overflow-x-auto print:overflow-visible" tabIndex={0} aria-label={t.title}>
          <h2 className="h2 mb-2">{t.title}</h2>
          <table className="table">
            <thead><tr>{t.header.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
        </section>
      ))}
      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        {boards.map((b) => (
          <section key={b.group.id} className="card min-w-0">
            <h2 className="h2 mb-1">{b.group.name} — {b.summary.approved}/22 · {b.summary.bingos.length} bingo(s)</h2>
            <BingoBoard data={b} />
          </section>
        ))}
      </div>
    </div>
  );
}

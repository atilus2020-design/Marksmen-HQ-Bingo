import { HEALTH_META } from "@/lib/bingo/calc";
import type { BoardData, YearRow } from "@/lib/data";

export interface Table {
  title: string;
  header: string[];
  rows: (string | number)[][];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Annual, quarterly and monthly performance tables (shared by the page, Excel and PDF exports). */
export function periodTable(boards: BoardData[], year: YearRow, asOf: string): Table[] {
  const approvedIn = (b: BoardData, from: number, to: number) =>
    b.goals.filter((g) => {
      const at = (g as unknown as { approved_at: string | null }).approved_at;
      if (g.status !== "approved" || !at) return false;
      const d = new Date(at);
      return d.getUTCFullYear() === year.year && d.getUTCMonth() >= from && d.getUTCMonth() <= to;
    }).length;

  const annual: Table = {
    title: `Annual performance (as of ${asOf})`,
    header: ["Group", "Completed", "Annual %", "Bingos", "Due met", "Health", "Points"],
    rows: boards.map((b) => [
      b.group.name,
      `${b.summary.approved}/${b.summary.totalGoals}`,
      `${b.summary.completionPct}%`,
      b.summary.bingos.length,
      b.health.due ? `${b.health.met}/${b.health.due}` : "—",
      HEALTH_META[b.health.label].label,
      b.points,
    ]),
  };
  const quarterly: Table = {
    title: "Quarterly: goals approved",
    header: ["Group", "Q1", "Q2", "Q3", "Q4", "Total"],
    rows: boards.map((b) => {
      const q = [0, 1, 2, 3].map((i) => approvedIn(b, i * 3, i * 3 + 2));
      return [b.group.name, ...q, q.reduce((a, c) => a + c, 0)];
    }),
  };
  const monthly: Table = {
    title: "Monthly: goals approved",
    header: ["Group", ...MONTHS],
    rows: boards.map((b) => [b.group.name, ...MONTHS.map((_, m) => approvedIn(b, m, m))]),
  };
  return [annual, quarterly, monthly];
}

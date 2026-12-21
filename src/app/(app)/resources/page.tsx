import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { STATUS_META } from "@/lib/bingo/types";
import { getYear, requireViewer } from "@/lib/data";

export const metadata: Metadata = { title: "Resource Center" };

const STATUS_HELP: Record<string, string> = {
  free: "counts toward bingo, not completion",
  upcoming: "no progress yet, not behind",
  in_progress: "work has started",
  submitted: "waiting on leadership review",
  completed: "approved by leadership ✓",
  behind: "past deadline or below pace",
};

const ROLES: [string, string, string, string, string][] = [
  ["View ministry dashboard", "Full", "Own groups", "Own groups", "Aggregate only"],
  ["View all bingo boards", "✓", "✓", "✓", "✓"],
  ["Create/modify official goals", "✓", "Propose change", "–", "–"],
  ["Assign group responsibilities", "✓", "Own group", "–", "–"],
  ["Submit progress / evidence", "✓", "Own group", "Own group", "–"],
  ["Approve goals", "✓", "Request review", "–", "–"],
  ["Event proposals", "✓", "Submit", "Suggest", "–"],
  ["Approve events", "✓", "–", "–", "–"],
  ["Record fundraising & expenses", "✓ (auto-approved)", "Own group (pending)", "–", "–"],
  ["View individual participation", "✓", "Own group", "Own profile", "–"],
  ["Manage users and roles", "✓", "–", "–", "✓"],
];

export default async function Resources() {
  await requireViewer();
  const year = await getYear();
  const weekly = year?.weekly_target ?? 48;
  const monthly = year?.monthly_target ?? 10;
  return (
    <div className="space-y-5">
      <PageHeader title="Resource Center" subtitle="How the bingo works, evidence guidelines and who can do what." />
      <section className="card space-y-2" aria-labelledby="how">
        <h2 id="how" className="h2">How the bingo works</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Every board is 5×5: <strong>22 goals + 3 free spaces</strong>. Columns are the group's 5 categories.</li>
          <li>Rows are timelines: <strong>Annual</strong> (due Dec 31), <strong>Midyear</strong> (Jun 30), <strong>First quarter</strong> (Mar 31), <strong>Weekly</strong> and <strong>Monthly</strong> (recurring).</li>
          <li>A square is marked when it is free or its goal is <strong>approved</strong> by leadership. Five marked in a row, column or diagonal = <strong>BINGO</strong> (12 possible lines).</li>
          <li>Free spaces help make bingos but never count toward completion. Completion is always out of 22. <strong>Blackout</strong> = all 22 approved.</li>
          <li>Weekly goals need <strong>{weekly} of 52</strong> weeks and monthly goals <strong>{monthly} of 12</strong> months (leadership can adjust). Logging one week never completes a square. If you fall below pace the square turns red, so keep logging.</li>
          <li>A group is <strong>on track</strong> when at least 70% of the goals due so far are met. It's about what's due now, not the whole year.</li>
        </ul>
        <h3 className="font-semibold">Square colors</h3>
        <ul className="grid gap-2 sm:grid-cols-3">
          {Object.entries(STATUS_META).map(([k, m]) => (
            <li key={k} className={`st-${k} rounded-lg p-2 text-sm font-semibold`}>{m.label}: <span className="font-normal">{STATUS_HELP[k]}</span></li>
          ))}
        </ul>
      </section>
      <section className="card space-y-2" aria-labelledby="ev">
        <h2 id="ev" className="h2">Evidence guidelines</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Upload photos, short videos, sign-in sheets, flyers or documents that prove the work happened. Photos are re-saved without location data.</li>
          <li>Files are private: only your group and leadership can open them.</li>
          <li><strong>Sensitive goals</strong> (evangelism, financial education): record <em>counts</em> and <em>anonymous</em> feedback only. No names, no photos of people being served, no personal financial details.</li>
          <li>Ask before photographing anyone. Never post a minor's photo without a parent's permission.</li>
          <li>Receipts: snap a clear photo of every receipt when you record an expense.</li>
        </ul>
      </section>
      <section className="card overflow-x-auto" aria-labelledby="roles" tabIndex={0}>
        <h2 id="roles" className="h2 mb-2">Who can do what</h2>
        <table className="table text-sm">
          <thead><tr><th scope="col">Capability</th><th scope="col">GovernMen Admin</th><th scope="col">Group Leader</th><th scope="col">Member</th><th scope="col">Tech Admin</th></tr></thead>
          <tbody>{ROLES.map((r) => <tr key={r[0]}>{r.map((c, i) => (i === 0 ? <th key={i} scope="row" className="text-left font-semibold">{c}</th> : <td key={i}>{c}</td>))}</tr>)}</tbody>
        </table>
      </section>
      <section className="card space-y-2" aria-labelledby="tpl">
        <h2 id="tpl" className="h2">Templates & training</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><Link className="underline" href="/guides/leader-guide.md">Leader guide (one page)</Link></li>
          <li><Link className="underline" href="/guides/admin-guide.md">Admin guide (one page)</Link></li>
          <li>Weekly report: attendance, wins, where you need help. Submit it in <Link className="underline" href="/reports">Reports</Link> every week.</li>
          <li>Event proposal checklist: purpose, date, audience, budget and funding plan, volunteers, materials, marketing needs. See <Link className="underline" href="/events">Events</Link>.</li>
        </ul>
      </section>
    </div>
  );
}

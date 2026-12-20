import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHeader } from "@/components/ui";
import { getGroups, getSupabase, requireViewer } from "@/lib/data";

export const metadata: Metadata = { title: "Ministry Calendar" };

export default async function CalendarPage() {
  await requireViewer();
  const supabase = await getSupabase();
  const [groups, { data: events }, { data: help }] = await Promise.all([
    getGroups(),
    supabase.from("events").select("id, name, date, time, group_id, status").in("status", ["approved", "completed"]).not("date", "is", null).order("date"),
    supabase.from("event_help_requests").select("event_id, group_id, accepted"),
  ]);
  const byMonth = new Map<string, NonNullable<typeof events>>();
  for (const e of events ?? []) {
    const k = e.date!.slice(0, 7);
    byMonth.set(k, [...(byMonth.get(k) ?? []), e]);
  }
  const g = (id: string) => groups.find((x) => x.id === id);
  return (
    <div className="space-y-5">
      <PageHeader title="Ministry Calendar" subtitle="Approved and completed events from every group." />
      {byMonth.size === 0 && <Empty>No approved events yet.</Empty>}
      {[...byMonth.entries()].map(([month, list]) => (
        <section key={month} aria-labelledby={`m-${month}`}>
          <h2 id={`m-${month}`} className="h2 mb-2">{new Date(month + "-01T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
          <ul className="space-y-2">
            {list.map((e) => {
              const helpers = (help ?? []).filter((h) => h.event_id === e.id && h.accepted !== false);
              return (
                <li key={e.id} className="card flex items-start gap-3">
                  <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-navy py-1 text-white">
                    <span className="text-xs uppercase">{new Date(e.date! + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}</span>
                    <span className="font-display text-2xl font-bold">{Number(e.date!.slice(8, 10))}</span>
                  </div>
                  <div>
                    <Link href={`/events?id=${e.id}`} className="font-semibold underline">{e.name}</Link>
                    <p className="text-sm muted">{e.time ?? ""} · hosted by {g(e.group_id)?.short_name}{e.status === "completed" ? " · completed" : ""}</p>
                    {helpers.length > 0 && <p className="text-sm">Helping: {helpers.map((h) => g(h.group_id)?.short_name).join(", ")}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

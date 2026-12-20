import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { getAllMemberships, getGroups, getProfilesMap, requireViewer } from "@/lib/data";

export const metadata: Metadata = { title: "Members" };

export default async function Members({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await requireViewer();
  const [profiles, ms, groups] = await Promise.all([getProfilesMap(), getAllMemberships(), getGroups()]);
  const q = (sp.q ?? "").toLowerCase();
  const list = [...profiles.values()].filter((p) => p.role !== "tech" && (!q || p.full_name.toLowerCase().includes(q) || p.skills.some((s) => s.toLowerCase().includes(q))));
  return (
    <div className="space-y-4">
      <PageHeader title="Member Directory" subtitle="Find a brother by name or skill." />
      <form method="get" className="flex gap-2">
        <label htmlFor="q" className="sr-only">Search members</label>
        <input id="q" name="q" className="input" placeholder="Search name or skill (e.g. cooking)" defaultValue={sp.q} />
        <button className="btn-primary">Search</button>
      </form>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => {
          const mine = ms.filter((m) => m.profile_id === p.id);
          return (
            <li key={p.id}>
              <Link href={`/members/${p.id}`} className="card flex items-center gap-3 hover:ring-2 hover:ring-gold">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy font-display text-lg text-white" aria-hidden="true">
                  {p.full_name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{p.full_name}{p.is_sample && <span className="chip ml-1 bg-gold text-navy-900">sample</span>}</span>
                  <span className="block truncate text-xs muted">{mine.map((m) => `${groups.find((g) => g.id === m.group_id)?.short_name}${m.is_leader ? " (leader)" : ""}`).join(", ") || "No group yet"}</span>
                  {p.skills.length > 0 && <span className="block truncate text-xs">{p.skills.join(" · ")}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

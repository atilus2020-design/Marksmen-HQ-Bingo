import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Flash, PageHeader } from "@/components/ui";
import { fmtDate, getAllMemberships, getGroups, getProfilesMap, getSupabase, getYears, requireViewer } from "@/lib/data";
import {
  awardBadge, changeAccessCode, clearSampleData, createMissingCodes, createYear, importGoals, makeCurrentYear, setAccessCodeActive, saveBoardSettings, saveGroup, saveYearSettings, setMembership, updateUser,
} from "@/app/actions/admin";
import { postAnnouncement } from "@/app/actions/ministry";
import { AnnouncementActions } from "@/components/AnnouncementActions";

export const metadata: Metadata = { title: "Admin Settings" };

const TABS = [
  ["users", "Access codes & people"],
  ["groups", "Groups & boards"],
  ["years", "Years & thresholds"],
  ["import", "Import goals"],
  ["recognition", "Badges & news"],
  ["data", "Sample data"],
  ["audit", "Audit log"],
] as const;

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  if (!viewer.isAdmin && !viewer.isTech) redirect("/?denied=admin");
  // Technical admin: users and accounts only (no finances, evidence or participation).
  const tabs = viewer.isAdmin ? TABS : TABS.filter(([k]) => k === "users");
  const tab = tabs.find(([k]) => k === sp.tab)?.[0] ?? "users";
  const back = `/admin?tab=${tab}`;

  return (
    <div className="space-y-4">
      <PageHeader title="Admin Settings" subtitle={viewer.isAdmin ? "Everything is data: groups, boards, years and goals can change without a developer." : "Technical admin: access codes and people."} />
      <nav aria-label="Admin sections" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
        {tabs.map(([k, label]) => (
          <a key={k} href={`/admin?tab=${k}`} aria-current={k === tab ? "page" : undefined} className={`btn whitespace-nowrap ${k === tab ? "bg-navy text-white" : "btn-ghost"}`}>{label}</a>
        ))}
      </nav>
      <Flash message={sp.msg} />
      <Flash message={sp.err} tone="red" />
      {tab === "users" && <Users back={back} isAdmin={viewer.isAdmin} selfId={viewer.profile.id} />}
      {tab === "groups" && <Groups back={back} />}
      {tab === "years" && <Years back={back} />}
      {tab === "import" && <Import back={back} />}
      {tab === "recognition" && <Recognition back={back} />}
      {tab === "data" && <SampleData back={back} />}
      {tab === "audit" && <Audit table={sp.table} />}
    </div>
  );
}

async function Users({ back, isAdmin, selfId }: { back: string; isAdmin: boolean; selfId: string }) {
  const [profiles, ms, groups, codes] = await Promise.all([getProfilesMap(), getAllMemberships(), getGroups(), getAccessCodes()]);
  const codeLabels = new Map(codes.map((c) => [c.id, c.label]));
  return (
    <div className="space-y-4">
      <AccessCodes back={back} isAdmin={isAdmin} profiles={[...profiles.values()]} />
      <section className="card overflow-x-auto" aria-labelledby="users-h" tabIndex={0}>
        <h2 id="users-h" className="h2 mb-1">People ({profiles.size})</h2>
        <p className="mb-2 text-sm muted">A person appears here the first time they enter a code with their name. Turn off &ldquo;Active&rdquo; to block one person without changing the code for everyone.</p>
        <table className="table text-sm">
          <thead><tr><th scope="col">Name</th><th scope="col">Role & status</th><th scope="col">Groups</th></tr></thead>
          <tbody>
            {[...profiles.values()].sort((a, b) => a.full_name.localeCompare(b.full_name)).map((p) => (
              <tr key={p.id}>
                <td className="align-top"><strong>{p.full_name}</strong>{p.is_sample && <span className="chip ml-1 bg-gold text-navy-900">sample</span>}<br /><span className="text-xs muted">{p.access_code_id ? `Code: ${codeLabels.get(p.access_code_id) ?? "removed"}` : "No code"}</span></td>
                <td className="align-top">
                  <form action={updateUser} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="id" value={p.id} />
                    <label className="sr-only" htmlFor={`role-${p.id}`}>Role for {p.full_name}</label>
                    <select id={`role-${p.id}`} name="role" defaultValue={p.role} className="input w-auto" disabled={p.id === selfId && !isAdmin}>
                      <option value="member">Member</option>
                      <option value="leader">Group Leader</option>
                      <option value="admin" disabled={!isAdmin}>GovernMen Admin</option>
                      <option value="tech">Technical Admin</option>
                    </select>
                    <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={p.active} className="h-5 w-5" /> Active</label>
                    <button className="btn-ghost px-3">Save</button>
                  </form>
                </td>
                <td className="align-top">
                  <ul className="mb-1 space-y-0.5">
                    {ms.filter((m) => m.profile_id === p.id).map((m) => (
                      <li key={m.group_id} className="flex items-center gap-1">
                        {groups.find((g) => g.id === m.group_id)?.short_name}{m.is_leader && " (leader)"}
                        <form action={setMembership}>
                          <input type="hidden" name="back" value={back} /><input type="hidden" name="profile" value={p.id} /><input type="hidden" name="group" value={m.group_id} />
                          <button name="mode" value="remove" className="min-h-tap px-2 text-red-700 underline dark:text-red-300" aria-label={`Remove ${p.full_name} from ${groups.find((g) => g.id === m.group_id)?.name}`}>remove</button>
                        </form>
                      </li>
                    ))}
                  </ul>
                  <form action={setMembership} className="flex flex-wrap gap-1">
                    <input type="hidden" name="back" value={back} /><input type="hidden" name="profile" value={p.id} />
                    <label className="sr-only" htmlFor={`grp-${p.id}`}>Group for {p.full_name}</label>
                    <select id={`grp-${p.id}`} name="group" className="input w-auto">{groups.map((g) => <option key={g.id} value={g.id}>{g.short_name}</option>)}</select>
                    <button name="mode" value="member" className="btn-ghost px-2">+ Member</button>
                    <button name="mode" value="leader" className="btn-ghost px-2">+ Leader</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

async function Groups({ back }: { back: string }) {
  const supabase = await getSupabase();
  const [groups, years] = await Promise.all([getGroups(), getYears()]);
  const current = years.find((y) => y.is_current);
  const { data: boards } = current ? await supabase.from("boards").select("id, group_id, categories, free_cells").eq("year_id", current.id) : { data: [] };
  return (
    <div className="space-y-4">
      {groups.map((g) => {
        const b = (boards ?? []).find((x) => x.group_id === g.id);
        return (
          <details key={g.id} className="card">
            <summary className="cursor-pointer font-display text-lg font-bold uppercase"><span className="mr-2 inline-block h-3 w-3 rounded-full" style={{ background: g.color }} aria-hidden="true" />{g.name}</summary>
            <form action={saveGroup} className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={g.id} />
              <GroupFields g={g} />
              <button className="btn-primary justify-self-start">Save group</button>
            </form>
            {b && (
              <form action={saveBoardSettings} className="mt-4 grid gap-3 border-t pt-3 sm:grid-cols-2">
                <input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={b.id} />
                <h3 className="font-semibold sm:col-span-2">{current?.year} board</h3>
                <div><label className="label" htmlFor={`cat-${b.id}`}>Categories (5, comma separated, columns 1–5)</label><input className="input" id={`cat-${b.id}`} name="categories" defaultValue={(b.categories as string[]).join(", ")} /></div>
                <div><label className="label" htmlFor={`free-${b.id}`}>Free spaces (row,col × 3)</label><input className="input" id={`free-${b.id}`} name="free_cells" defaultValue={(b.free_cells as number[][]).map((c) => c.join(",")).join(" ")} /></div>
                <button className="btn-primary justify-self-start">Save board</button>
              </form>
            )}
          </details>
        );
      })}
      <section className="card" aria-labelledby="new-g">
        <h2 id="new-g" className="h2 mb-2">Add a group</h2>
        <form action={saveGroup} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="back" value={back} />
          <GroupFields />
          <div className="sm:col-span-2"><label className="label" htmlFor="new-cats">Board categories for {current?.year ?? "the current year"} (5, comma separated)</label><input className="input" id="new-cats" name="categories" placeholder="Meetings, Outreach, Events, Impact, Retention" /></div>
          <button className="btn-gold justify-self-start">Create group</button>
        </form>
      </section>
    </div>
  );
}

function GroupFields({ g }: { g?: { id: string; name: string; short_name: string; purpose: string | null; color: string; sort_order: number } }) {
  const id = g?.id ?? "new";
  return (
    <>
      <div><label className="label" htmlFor={`n-${id}`}>Name</label><input className="input" id={`n-${id}`} name="name" defaultValue={g?.name} required /></div>
      <div><label className="label" htmlFor={`s-${id}`}>Short name (used in imports)</label><input className="input" id={`s-${id}`} name="short_name" defaultValue={g?.short_name} required /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`p-${id}`}>Purpose</label><input className="input" id={`p-${id}`} name="purpose" defaultValue={g?.purpose ?? ""} /></div>
      <div><label className="label" htmlFor={`c-${id}`}>Color</label><input className="input h-11" id={`c-${id}`} name="color" type="color" defaultValue={g?.color ?? "#167DB0"} /></div>
      <div><label className="label" htmlFor={`o-${id}`}>Sort order</label><input className="input" id={`o-${id}`} name="sort_order" type="number" min={0} max={99} defaultValue={g?.sort_order ?? 10} /></div>
    </>
  );
}

async function Years({ back }: { back: string }) {
  const supabase = await getSupabase();
  const { data } = await supabase.from("years").select("*").order("year", { ascending: false });
  const years = (data ?? []) as Record<string, unknown>[];
  const num = (y: Record<string, unknown>, k: string, label: string, max: number) => (
    <div><label className="label" htmlFor={`${k}-${y.id}`}>{label}</label><input className="input" id={`${k}-${y.id}`} name={k} type="number" min={0} max={max} defaultValue={y[k] as number} required /></div>
  );
  return (
    <div className="space-y-4">
      {years.map((y) => (
        <section key={y.id as string} className="card" aria-labelledby={`y-${y.id}`}>
          <h2 id={`y-${y.id}`} className="h2 mb-2">{y.year as number} {y.is_current ? <span className="chip bg-gold text-navy-900">current</span> : null}</h2>
          <form action={saveYearSettings} className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={y.id as string} />
            {num(y, "weekly_target", "Weekly target (of 52)", 52)}
            {num(y, "monthly_target", "Monthly target (of 12)", 12)}
            {num(y, "retention_years", "Keep records (years)", 50)}
            {num(y, "on_track_pct", "On track at ≥ %", 100)}
            {num(y, "attention_pct", "Needs attention at ≥ %", 100)}
            <div />
            {num(y, "points_per_goal", "Points per approved goal", 1000)}
            {num(y, "points_per_bingo", "Points per bingo", 1000)}
            {num(y, "points_per_log", "Points per recurring log", 1000)}
            <div className="sm:col-span-3">
              <label className="label" htmlFor={`asof-${y.id}`}>&ldquo;As-of&rdquo; date override (testing & demos only. Leave empty in real use)</label>
              <input className="input sm:w-60" id={`asof-${y.id}`} name="as_of_override" type="date" defaultValue={(y.as_of_override as string) ?? ""} />
            </div>
            <button className="btn-primary justify-self-start">Save {y.year as number}</button>
          </form>
          {!y.is_current && (
            <form action={makeCurrentYear} className="mt-2"><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={y.id as string} /><button className="btn-ghost">Make {y.year as number} the current year</button></form>
          )}
        </section>
      ))}
      <section className="card" aria-labelledby="ny">
        <h2 id="ny" className="h2 mb-2">Create next year&apos;s boards</h2>
        <p className="mb-2 text-sm muted">Copies every board, goal and checklist from a template year. Deadlines move to the new year; progress starts fresh.</p>
        <form action={createYear} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="back" value={back} />
          <div><label className="label" htmlFor="from">Template year</label><select className="input" id="from" name="from">{years.map((y) => <option key={y.id as string}>{y.year as number}</option>)}</select></div>
          <div><label className="label" htmlFor="to">New year</label><input className="input w-28" id="to" name="to" type="number" min={2000} max={2100} defaultValue={((years[0]?.year as number) ?? 2027) + 1} /></div>
          <button className="btn-gold">Create year</button>
        </form>
      </section>
    </div>
  );
}

async function Import({ back }: { back: string }) {
  const years = await getYears();
  return (
    <section className="card space-y-3" aria-labelledby="imp">
      <h2 id="imp" className="h2">Import goals from Excel</h2>
      <p className="text-sm">Use the existing ministry workbooks: put the goals on a sheet named <strong>Goals</strong> with these columns: Group, Row, Col, Category, Timeline, Title, Description, Why it matters, Kind, Target, Unit, Deadline, Completion requirements, Evidence types, Milestones, Sensitive. Nothing is imported if any row has an error.</p>
      <p><a className="btn-ghost" href={`/api/export/template?year=${years.find((y) => y.is_current)?.year ?? ""}`}>Download template (pre-filled with current goals)</a></p>
      <form action={importGoals} className="grid gap-3 sm:grid-cols-3">
        <input type="hidden" name="back" value={back} />
        <div><label className="label" htmlFor="imp-year">Year</label><select className="input" id="imp-year" name="year">{years.map((y) => <option key={y.id} value={y.id}>{y.year}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="imp-file">Workbook (.xlsx, up to 5 MB)</label><input className="input" id="imp-file" name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required /></div>
        <label className="flex items-center gap-2 sm:col-span-3"><input type="checkbox" name="replace" className="h-5 w-5" /> Replace goals that already exist in the same square (keeps nothing of the old goal&apos;s progress)</label>
        <button className="btn-gold justify-self-start">Import</button>
      </form>
    </section>
  );
}

async function Recognition({ back }: { back: string }) {
  const supabase = await getSupabase();
  const [groups, years, { data: badges }, { data: posts }] = await Promise.all([
    getGroups(),
    getYears(),
    supabase.from("badges").select("id, name, icon").eq("manual", true),
    supabase.from("announcements").select("id, title, body, pinned, published_at").order("pinned", { ascending: false }).order("published_at", { ascending: false }),
  ]);
  const current = years.find((y) => y.is_current);
  return (
    <div className="space-y-4">
      <section className="card" aria-labelledby="aw">
        <h2 id="aw" className="h2 mb-2">Award a badge</h2>
        <form action={awardBadge} className="grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="back" value={back} />{current && <input type="hidden" name="year" value={current.id} />}
          <div><label className="label" htmlFor="aw-b">Badge</label><select className="input" id="aw-b" name="badge">{(badges ?? []).map((b) => <option key={b.id} value={b.id}>{b.icon} {b.name}</option>)}</select></div>
          <div><label className="label" htmlFor="aw-g">Group</label><select className="input" id="aw-g" name="group">{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
          <div><label className="label" htmlFor="aw-n">Why (optional)</label><input className="input" id="aw-n" name="note" /></div>
          <button className="btn-gold justify-self-start">Award</button>
        </form>
      </section>
      <section className="card" aria-labelledby="an">
        <h2 id="an" className="h2 mb-2">Post an announcement</h2>
        <form action={postAnnouncement} className="grid gap-3">
          <input type="hidden" name="back" value={back} />
          <div><label className="label" htmlFor="an-t">Title</label><input className="input" id="an-t" name="title" required /></div>
          <div><label className="label" htmlFor="an-b">Message</label><textarea className="input" id="an-b" name="body" rows={3} required /></div>
          <label className="flex items-center gap-2"><input type="checkbox" name="pinned" className="h-5 w-5" /> Pin to the top of Home</label>
          <button className="btn-primary justify-self-start">Post</button>
        </form>
      </section>
      <section className="card" aria-labelledby="an-all">
        <h2 id="an-all" className="h2 mb-2">All announcements ({(posts ?? []).length})</h2>
        <p className="muted mb-2 text-sm">Home shows the newest 4, pinned first.</p>
        {(posts ?? []).length === 0 ? (
          <p className="muted text-sm">None posted yet.</p>
        ) : (
          <ul className="space-y-3">
            {(posts ?? []).map((p) => (
              <li key={p.id} className="border-l-4 border-gold pl-3">
                <p className="font-semibold">{p.pinned ? "📌 " : ""}{p.title}</p>
                <p className="text-sm">{p.body}</p>
                <p className="text-xs muted">{fmtDate(p.published_at)}</p>
                <AnnouncementActions id={p.id} title={p.title} pinned={p.pinned} back={back} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

async function SampleData({ back }: { back: string }) {
  const profiles = await getProfilesMap();
  const samples = [...profiles.values()].filter((p) => p.is_sample).length;
  return (
    <section className="card space-y-3 border-2 border-red-600" aria-labelledby="sd">
      <h2 id="sd" className="h2">Clear sample data</h2>
      <p>Removes the {samples} clearly marked sample people (all named “Sample …”) and everything they logged: progress, comments, evidence, reports, events and finance entries. Goals they approved go back to active. Real users and the goals themselves are kept. <strong>This cannot be undone.</strong></p>
      <p className="text-sm muted">You must be signed in as a real (non-sample) admin.</p>
      <form action={clearSampleData} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="back" value={back} />
        <div><label className="label" htmlFor="confirm">Type CLEAR to confirm</label><input className="input w-40" id="confirm" name="confirm" autoComplete="off" required pattern="CLEAR" /></div>
        <button className="btn-danger">Clear sample data</button>
      </form>
    </section>
  );
}

async function Audit({ table }: { table?: string }) {
  const supabase = await getSupabase();
  const profiles = await getProfilesMap();
  let q = supabase.from("audit_log").select("*").order("at", { ascending: false }).limit(200);
  if (table) q = q.eq("table_name", table);
  const { data } = await q;
  const rows = (data ?? []) as { id: number; actor_id: string | null; table_name: string; row_id: string | null; action: string; before: unknown; after: unknown; at: string }[];
  const tables = ["goals", "goal_reviews", "goal_period_logs", "goal_milestones", "goal_counter_entries", "evidence", "weekly_reports", "events", "finance_entries", "profiles", "group_memberships", "groups", "boards", "years"];
  return (
    <section className="card space-y-3" aria-labelledby="au">
      <h2 id="au" className="h2">Audit log</h2>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value="audit" />
        <div><label className="label" htmlFor="au-t">Table</label><select className="input" id="au-t" name="table" defaultValue={table ?? ""}><option value="">All</option>{tables.map((t) => <option key={t}>{t}</option>)}</select></div>
        <button className="btn-ghost">Filter</button>
      </form>
      <p className="text-xs muted">Latest 200 changes. Who, what, when, and before/after values.</p>
      <ul className="space-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="rounded-lg border p-2">
            <p><strong>{r.action}</strong> {r.table_name} · {r.actor_id ? profiles.get(r.actor_id)?.full_name ?? "unknown" : "system"} · {fmtDate(r.at)} {new Date(r.at).toLocaleTimeString("en-US", { timeZone: process.env.APP_TIMEZONE ?? "America/New_York" })}</p>
            <details><summary className="cursor-pointer text-xs underline">Before / after</summary>
              <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify({ before: r.before, after: r.after }, null, 1)}</pre>
            </details>
          </li>
        ))}
        {rows.length === 0 && <li className="muted">No changes recorded yet.</li>}
      </ul>
    </section>
  );
}

interface AccessCode {
  id: string;
  label: string;
  role: string;
  group_id: string | null;
  code: string;
  active: boolean;
  rotated_at: string;
}

async function getAccessCodes(): Promise<AccessCode[]> {
  const { data } = await (await getSupabase()).from("access_codes").select("id, label, role, group_id, code, active, rotated_at");
  const order = { admin: 0, tech: 1, leader: 2, member: 3 } as Record<string, number>;
  return ((data ?? []) as AccessCode[]).sort((a, b) => a.label.localeCompare(b.label) || order[a.role] - order[b.role]);
}

const ROLE_HELP: Record<string, string> = {
  admin: "Approves goals and events, sees everything",
  tech: "Maintains the app; cannot see money or evidence",
  leader: "Submits progress and reports for this group",
  member: "Logs progress and suggests events for this group",
};

async function AccessCodes({ back, isAdmin, profiles }: { back: string; isAdmin: boolean; profiles: { access_code_id: string | null }[] }) {
  const codes = await getAccessCodes();
  const used = (id: string) => profiles.filter((p) => p.access_code_id === id).length;
  const show = (c: string) => (c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);
  return (
    <section className="card space-y-3" aria-labelledby="codes-h">
      <div>
        <h2 id="codes-h" className="h2">Access codes</h2>
        <p className="text-sm muted">
          The app opens to a code screen. The code decides what a person can do; then they type their name so their work is credited to them.
          Share each code only with the people in that role. Changing or turning off a code signs out everyone who used it.
          {!isAdmin && " The Admin code is hidden from technical admins."}
        </p>
      </div>
      <ul className="space-y-2">
        {codes.map((c) => (
          <li key={c.id} className={`rounded-lg border p-3 ${c.active ? "border-black/10 dark:border-white/15" : "border-red-300 opacity-80"}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <strong>{c.label}</strong> {!c.active && <span className="chip tone-red">Off</span>}
                <p className="text-xs muted">{ROLE_HELP[c.role]} · {used(c.id)} {used(c.id) === 1 ? "person" : "people"}</p>
              </div>
              <details>
                <summary className="btn-ghost cursor-pointer px-3">Show code</summary>
                <p className="mt-1 select-all font-display text-2xl tracking-[0.2em]" aria-label={`Code for ${c.label}`}>{show(c.code)}</p>
              </details>
            </div>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <form action={changeAccessCode} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="back" value={back} />
                <input type="hidden" name="id" value={c.id} />
                <div>
                  <label className="label" htmlFor={`code-${c.id}`}>New code (blank = random)</label>
                  <input className="input w-44 uppercase" id={`code-${c.id}`} name="code" maxLength={40} autoComplete="off" spellCheck={false} placeholder="optional" />
                </div>
                <button className="btn-ghost px-3">Change code</button>
              </form>
              <form action={setAccessCodeActive}>
                <input type="hidden" name="back" value={back} />
                <input type="hidden" name="id" value={c.id} />
                <button name="active" value={c.active ? "off" : "on"} className="btn-ghost px-3">{c.active ? "Turn off" : "Turn on"}</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      <form action={createMissingCodes}>
        <input type="hidden" name="back" value={back} />
        <button className="btn-ghost">Create codes for new groups</button>
      </form>
    </section>
  );
}

import type { Metadata } from "next";
import { Empty, Flash, PageHeader } from "@/components/ui";
import { fmtDate, fmtMoney, getGroups, getSupabase, getYear, requireViewer } from "@/lib/data";
import { createEvent, promoteSuggestion, recordOutcome, removeApprovedEvent, respondHelp, reviewEventAs } from "@/app/actions/ministry";

export const metadata: Metadata = { title: "Event Proposals" };

type Ev = { id: string; group_id: string; name: string; description: string | null; purpose: string | null; date: string | null; time: string | null; audience: string | null; est_attendance: number | null; budget: number | null; funding_plan: string | null; volunteers_needed: number | null; marketing_needs: string | null; status: string; proposed_by: string };
const FLOW = ["suggested", "proposed", "returned", "approved", "completed", "rejected"] as const;
const LABEL: Record<string, string> = { suggested: "Member suggestions", proposed: "Awaiting leadership review", returned: "Returned for changes", approved: "Approved — group preparing", completed: "Completed & verified", rejected: "Not approved" };

export default async function EventsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const supabase = await getSupabase();
  const [groups, year, { data: events }, { data: help }, { data: outcomes }] = await Promise.all([
    getGroups(),
    getYear(),
    supabase.from("events").select("*").order("date", { ascending: true, nullsFirst: false }),
    supabase.from("event_help_requests").select("*"),
    supabase.from("event_outcomes").select("*"),
  ]);
  const gname = (id: string) => groups.find((g) => g.id === id)?.short_name ?? "";
  const myGroups = groups.filter((g) => viewer.memberOf.includes(g.id) || viewer.isAdmin);
  const back = "/events";

  return (
    <div className="space-y-6">
      <PageHeader title="Event Proposals" subtitle="Propose → leadership review → prepare → event → outcome → leadership verifies." />
      <Flash message={sp.msg} />
      <Flash message={sp.err} tone="red" />

      {!viewer.isTech && myGroups.length > 0 && (
        <details className="card" open={!events?.length}>
          <summary className="h2 cursor-pointer">{viewer.leaderOf.length || viewer.isAdmin ? "Propose an event" : "Suggest an event idea"}</summary>
          <p className="mt-1 text-sm muted">{viewer.leaderOf.length || viewer.isAdmin ? "Leaders submit proposals for leadership review." : "Members suggest ideas; your group leader can turn them into proposals."}</p>
          <form action={createEvent} className="mt-3 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="back" value={back} />
            {year && <input type="hidden" name="year" value={year.id} />}
            <F label="Group" name="group" select={myGroups.map((g) => [g.id, g.name])} />
            <F label="Event name" name="name" required />
            <F label="Date" name="date" type="date" />
            <F label="Time" name="time" />
            <F label="Purpose" name="purpose" />
            <F label="Audience" name="audience" />
            <F label="Estimated attendance" name="est_attendance" type="number" />
            <F label="Budget ($)" name="budget" type="number" />
            <F label="Funding plan" name="funding_plan" />
            <F label="Volunteers needed" name="volunteers_needed" type="number" />
            <F label="Materials" name="materials" />
            <F label="Marketing needs" name="marketing_needs" />
            <div className="sm:col-span-2"><F label="Description" name="description" textarea /></div>
            {(viewer.leaderOf.length > 0 || viewer.isAdmin) && (
              <fieldset className="sm:col-span-2">
                <legend className="label">Request help from other groups</legend>
                <div className="flex flex-wrap gap-3">
                  {groups.filter((g) => !g.is_leadership).map((g) => (
                    <label key={g.id} className="flex min-h-tap items-center gap-2"><input type="checkbox" name="help" value={g.id} className="h-5 w-5" /> {g.short_name}</label>
                  ))}
                </div>
              </fieldset>
            )}
            <button className="btn-gold sm:col-span-2 sm:justify-self-start">{viewer.leaderOf.length || viewer.isAdmin ? "Submit proposal" : "Send suggestion"}</button>
          </form>
        </details>
      )}

      {FLOW.map((status) => {
        const list = ((events ?? []) as Ev[]).filter((e) => e.status === status);
        if (!list.length) return null;
        return (
          <section key={status} aria-labelledby={`s-${status}`}>
            <h2 id={`s-${status}`} className="h2 mb-2">{LABEL[status]} ({list.length})</h2>
            <ul className="grid gap-3 lg:grid-cols-2">
              {list.map((e) => {
                const hs = (help ?? []).filter((h) => h.event_id === e.id);
                const out = (outcomes ?? []).find((o) => o.event_id === e.id);
                return (
                  <li key={e.id} id={e.id} className={`card space-y-2 ${sp.id === e.id ? "ring-2 ring-gold" : ""}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-bold uppercase">{e.name}</h3>
                      <span className="chip bg-navy text-white">{gname(e.group_id)}</span>
                    </div>
                    <p className="text-sm muted">{fmtDate(e.date)} {e.time ?? ""} · {e.audience ?? ""}</p>
                    {e.description && <p className="text-sm">{e.description}</p>}
                    <p className="text-sm">Budget {fmtMoney(e.budget)} · Est. {e.est_attendance ?? "—"} people · {e.volunteers_needed ?? 0} volunteers</p>
                    {hs.length > 0 && (
                      <ul className="flex flex-wrap gap-1 text-xs">
                        {hs.map((h) => (
                          <li key={h.id} className="chip border" style={{ borderColor: "var(--border)" }}>
                            Help: {gname(h.group_id)} {h.accepted === true ? "✓ in" : h.accepted === false ? "✗ declined" : "· asked"}
                            {h.accepted === null && viewer.canLead(h.group_id) && (
                              <form action={respondHelp} className="inline">
                                <input type="hidden" name="back" value={back} />
                                <input type="hidden" name="id" value={h.id} />
                                <button className="underline" name="accepted" value="1">Accept</button>
                              </form>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {status === "suggested" && viewer.canLead(e.group_id) && (
                      <form action={promoteSuggestion}><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={e.id} /><button className="btn-primary">Turn into a proposal</button></form>
                    )}
                    {viewer.isAdmin && (status === "proposed" || (status === "approved" && out)) && (
                      <form action={reviewEventAs.bind(null, status === "proposed" ? "approved" : "completed")} className="space-y-2">
                        <input type="hidden" name="back" value={back} />
                        <input type="hidden" name="id" value={e.id} />
                        <label className="label" htmlFor={`n-${e.id}`}>Leadership note</label>
                        <input className="input" id={`n-${e.id}`} name="note" />
                        <div className="flex flex-wrap gap-2">
                          {status === "proposed" ? (
                            <>
                              <button className="btn btn-ok" formAction={reviewEventAs.bind(null, "approved")}>Approve</button>
                              <button className="btn-ghost" formAction={reviewEventAs.bind(null, "returned")}>Return</button>
                              <button className="btn-danger" formAction={reviewEventAs.bind(null, "rejected")}>Reject</button>
                            </>
                          ) : (
                            <button className="btn btn-ok" formAction={reviewEventAs.bind(null, "completed")}>Verify outcome & complete</button>
                          )}
                        </div>
                      </form>
                    )}
                    {status === "approved" && viewer.canLead(e.group_id) && (
                      <details>
                        <summary className="btn-ghost cursor-pointer">{out ? "Update outcome" : "Report outcome"}</summary>
                        <form action={recordOutcome} className="mt-2 grid grid-cols-2 gap-2">
                          <input type="hidden" name="back" value={back} />
                          <input type="hidden" name="id" value={e.id} />
                          <F label="Attendance" name="attendance" type="number" defaultValue={out?.attendance ?? ""} />
                          <F label="Amount spent" name="amount_spent" type="number" defaultValue={out?.amount_spent ?? ""} />
                          <F label="Amount raised" name="amount_raised" type="number" defaultValue={out?.amount_raised ?? ""} />
                          <div className="col-span-2"><F label="Notes & impact" name="notes" textarea defaultValue={out?.notes ?? ""} /></div>
                          <button className="btn-primary col-span-2 justify-self-start">Save outcome</button>
                        </form>
                      </details>
                    )}
                    {viewer.isAdmin && status === "approved" && (
                      <details>
                        <summary className="btn-ghost cursor-pointer list-none" aria-label={`Remove event: ${e.name}`}>Remove event</summary>
                        <form action={removeApprovedEvent} className="mt-2 flex flex-wrap items-center gap-2">
                          <input type="hidden" name="back" value={back} />
                          <input type="hidden" name="id" value={e.id} />
                          <span className="text-sm">Remove from Events and the calendar for everyone? This also deletes its help requests, review notes and any reported outcome.</span>
                          <button className="btn-danger">Yes, remove</button>
                        </form>
                      </details>
                    )}
                    {out && <p className="text-sm">Outcome: {out.attendance ?? "—"} attended · spent {fmtMoney(out.amount_spent)} · raised {fmtMoney(out.amount_raised)}{out.verified_at ? " · ✓ verified" : ""}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {!events?.length && <Empty>No events yet.</Empty>}
    </div>
  );
}

function F({ label, name, type = "text", required, textarea, select, defaultValue }: { label: string; name: string; type?: string; required?: boolean; textarea?: boolean; select?: [string, string][]; defaultValue?: string | number }) {
  const id = `ev-${name}`;
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {select ? (
        <select className="input" id={id} name={name}>{select.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      ) : textarea ? (
        <textarea className="input" id={id} name={name} rows={2} defaultValue={defaultValue} />
      ) : (
        <input className="input" id={id} name={name} type={type} required={required} defaultValue={defaultValue} step={type === "number" ? "any" : undefined} />
      )}
    </div>
  );
}

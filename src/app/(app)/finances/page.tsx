import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Empty, Flash, PageHeader, Stat } from "@/components/ui";
import { fmtDate, fmtMoney, getGroups, getProfilesMap, getSupabase, getYear, requireViewer, todayIso } from "@/lib/data";
import { addFinanceEntry, decideFinanceAs } from "@/app/actions/ministry";

export const metadata: Metadata = { title: "Financial Tracker" };

/** Recordkeeping only — no payment processing. Hidden from the technical admin (UI + RLS). */
export default async function FinancesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  if (viewer.isTech) redirect("/?denied=finance");
  const supabase = await getSupabase();
  const [groups, year, profiles, { data: entries }] = await Promise.all([
    getGroups(),
    getYear(),
    getProfilesMap(),
    supabase.from("finance_entries").select("*").order("date", { ascending: false }),
  ]);
  type E = { id: string; group_id: string; type: "income" | "expense"; amount: number; description: string; date: string; status: string; receipt_path: string | null; created_by: string };
  const list = (entries ?? []) as E[];
  const visibleGroups = groups.filter((g) => list.some((e) => e.group_id === g.id) || viewer.inGroup(g.id));
  const sum = (gid: string, t: string, s = "approved") => list.filter((e) => e.group_id === gid && e.type === t && e.status === s).reduce((n, e) => n + Number(e.amount), 0);
  const receipts = list.filter((e) => e.receipt_path);
  const signed = receipts.length ? (await supabase.storage.from("receipts").createSignedUrls(receipts.map((e) => e.receipt_path!), 3600)).data ?? [] : [];
  const canRecord = groups.filter((g) => viewer.canLead(g.id));

  return (
    <div className="space-y-6">
      <PageHeader title="Financial Tracker" subtitle="Funds raised, expenses and approvals per group. Recordkeeping only." />
      <Flash message={sp.msg} />
      <Flash message={sp.err} tone="red" />
      {visibleGroups.length === 0 && <Empty>Financial records are visible to group members and leadership.</Empty>}
      <div className="grid gap-4 lg:grid-cols-2">
        {visibleGroups.map((g) => {
          const raised = sum(g.id, "income");
          const spent = sum(g.id, "expense");
          const pending = list.filter((e) => e.group_id === g.id && e.status === "pending");
          return (
            <section key={g.id} className="card space-y-3" aria-labelledby={`f-${g.id}`}>
              <h2 id={`f-${g.id}`} className="h2">{g.name}</h2>
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Raised" value={fmtMoney(raised)} />
                <Stat label="Spent" value={fmtMoney(spent)} />
                <Stat label="Net" value={fmtMoney(raised - spent)} />
              </div>
              {pending.length > 0 && (
                <div>
                  <h3 className="font-semibold">Pending approval</h3>
                  <ul className="space-y-1 text-sm">
                    {pending.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{e.type === "income" ? "+" : "−"}{fmtMoney(e.amount)} · {e.description} · {fmtDate(e.date)}</span>
                        {viewer.isAdmin && (
                          <form action={decideFinanceAs.bind(null, "approved")} className="flex gap-1">
                            <input type="hidden" name="back" value="/finances" />
                            <input type="hidden" name="id" value={e.id} />
                            <button className="btn btn-ok px-3" formAction={decideFinanceAs.bind(null, "approved")}>Approve</button>
                            <button className="btn-ghost px-3" formAction={decideFinanceAs.bind(null, "rejected")}>Reject</button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <details>
                <summary className="cursor-pointer font-semibold">All entries</summary>
                <table className="table mt-2">
                  <thead><tr><th scope="col">Date</th><th scope="col">Item</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead>
                  <tbody>
                    {list.filter((e) => e.group_id === g.id).map((e) => {
                      const url = signed.find((s) => s.path === e.receipt_path)?.signedUrl;
                      return (
                        <tr key={e.id}>
                          <td>{fmtDate(e.date)}</td>
                          <td>{e.description}{url && <> · <a className="underline" href={url} target="_blank" rel="noopener noreferrer">receipt</a></>}<br /><span className="text-xs muted">{profiles.get(e.created_by)?.full_name}</span></td>
                          <td>{e.type === "income" ? "+" : "−"}{fmtMoney(e.amount)}</td>
                          <td>{e.status}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </details>
            </section>
          );
        })}
      </div>
      {canRecord.length > 0 && (
        <section className="card" aria-labelledby="rec-h">
          <h2 id="rec-h" className="h2 mb-2">Record income or an expense</h2>
          <p className="mb-2 text-sm muted">{viewer.isAdmin ? "Leadership entries are approved automatically." : "Your entry will wait for leadership approval."}</p>
          <form action={addFinanceEntry} className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="back" value="/finances" />
            {year && <input type="hidden" name="year" value={year.id} />}
            <div><label className="label" htmlFor="fg">Group</label><select className="input" id="fg" name="group">{canRecord.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
            <div><label className="label" htmlFor="ft">Type</label><select className="input" id="ft" name="type"><option value="income">Funds raised</option><option value="expense">Expense</option></select></div>
            <div><label className="label" htmlFor="fa">Amount ($)</label><input className="input" id="fa" name="amount" type="number" step="0.01" min="0.01" inputMode="decimal" required /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="fd">Description</label><input className="input" id="fd" name="description" required maxLength={500} /></div>
            <div><label className="label" htmlFor="fdt">Date</label><input className="input" id="fdt" name="date" type="date" defaultValue={todayIso()} required /></div>
            <div className="sm:col-span-3"><label className="label" htmlFor="fr">Receipt (photo or PDF, optional)</label><input className="input" id="fr" name="receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" /></div>
            <button className="btn-gold sm:justify-self-start">Record</button>
          </form>
        </section>
      )}
    </div>
  );
}

import { canSubmit, currentPeriod, goalProgress, recurringPace } from "@/lib/bingo/calc";
import { TIMELINES } from "@/lib/bingo/types";
import { type BoardData, type Viewer, type YearRow, asOfFor, fmtDate, getProfilesMap, getSupabase, getAllMemberships, settingsFor } from "@/lib/data";
import {
  addComment,
  addCounterEntry,
  assignGoal,
  decideProposal,
  deleteEvidence,
  editGoal,
  proposeChange,
  reopenGoal,
  reviewGoal,
  submitGoal,
  toggleMilestone,
  togglePeriod,
  uploadEvidence,
  volunteer,
} from "@/app/actions/goals";
import { PanelShell } from "./PanelShell";
import { ProgressBar, StatusChip } from "./ui";

export async function GoalPanel({
  goalId,
  board,
  viewer,
  year,
  back,
  closeHref,
}: {
  goalId: string;
  board: BoardData;
  viewer: Viewer;
  year: YearRow;
  back: string;
  closeHref: string;
}) {
  const g = board.goals.find((x) => x.id === goalId);
  if (!g) return null;
  const supabase = await getSupabase();
  const groupId = board.group.id;
  const canContribute = !viewer.isTech && viewer.inGroup(groupId);
  const canLead = viewer.canLead(groupId);
  const canSeePrivate = !viewer.isTech && (viewer.isAdmin || viewer.memberOf.includes(groupId));
  const settings = settingsFor(year);
  const asOf = asOfFor(year);

  const [milestones, logs, counters, volunteers, reviews, comments, evidence, proposals, profiles, memberships] = await Promise.all([
    supabase.from("goal_milestones").select("*").eq("goal_id", goalId).order("position"),
    canSeePrivate ? supabase.from("goal_period_logs").select("*").eq("goal_id", goalId).order("period") : Promise.resolve({ data: [] }),
    canSeePrivate ? supabase.from("goal_counter_entries").select("*").eq("goal_id", goalId).order("at", { ascending: false }) : Promise.resolve({ data: [] }),
    supabase.from("goal_volunteers").select("profile_id").eq("goal_id", goalId),
    canSeePrivate ? supabase.from("goal_reviews").select("*").eq("goal_id", goalId).order("at", { ascending: false }) : Promise.resolve({ data: [] }),
    canSeePrivate ? supabase.from("comments").select("*").eq("goal_id", goalId).order("at") : Promise.resolve({ data: [] }),
    canSeePrivate ? supabase.from("evidence").select("*").eq("goal_id", goalId).order("at", { ascending: false }) : Promise.resolve({ data: [] }),
    canLead ? supabase.from("goal_change_proposals").select("*").eq("goal_id", goalId).eq("status", "pending") : Promise.resolve({ data: [] }),
    getProfilesMap(),
    getAllMemberships(),
  ]);
  const name = (id?: string | null) => (id ? profiles.get(id)?.full_name ?? "Former member" : "—");
  const ev = (evidence.data ?? []) as { id: string; storage_path: string; file_name: string; mime: string; kind: string; note: string | null; uploaded_by: string; at: string }[];
  const signed = ev.length
    ? (await supabase.storage.from("evidence").createSignedUrls(ev.map((e) => e.storage_path), 3600)).data ?? []
    : [];
  const urlFor = (p: string) => signed.find((s) => s.path === p)?.signedUrl ?? undefined;

  const progress = goalProgress(g.input, settings, asOf, g.unit);
  const submittable = canSubmit(g.input, settings, asOf);
  const isVolunteer = (volunteers.data ?? []).some((v) => v.profile_id === viewer.profile.id);
  const groupMembers = memberships.filter((m) => m.group_id === groupId).map((m) => profiles.get(m.profile_id)).filter(Boolean);
  const locked = g.status === "submitted" || g.status === "approved";
  const periodsDone = new Set(((logs.data ?? []) as { period: number }[]).map((l) => l.period));
  const loggedPublic = new Set(g.loggedPeriods);
  const Hidden = () => (
    <>
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="goal" value={g.id} />
    </>
  );

  return (
    <PanelShell title={g.title} closeHref={closeHref}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip status={g.squareStatus} />
        <span className="chip bg-navy text-white">{board.group.short_name}</span>
        <span className="chip border" style={{ borderColor: "var(--border)" }}>{g.category}</span>
        <span className="chip border" style={{ borderColor: "var(--border)" }}>{TIMELINES[g.row - 1].label}</span>
      </div>

      {g.sensitive && (
        <div role="note" className="rounded-lg border-2 border-gold p-3 text-sm">
          <strong>Privacy:</strong> this is a sensitive goal. Record counts and anonymous feedback only — no names, no photos of people
          being served, and no personal financial details.
        </div>
      )}

      <section className="card space-y-2" aria-labelledby="about-h">
        <h3 id="about-h" className="h2">About this goal</h3>
        {g.description && <p>{g.description}</p>}
        {g.why_it_matters && (
          <p>
            <strong>Why it matters:</strong> {g.why_it_matters}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <dt className="muted">Assigned to</dt>
            <dd className="font-semibold">{g.assignee_type === "member" ? name(g.assignee_profile_id) : `Whole team (${board.group.short_name})`}</dd>
          </div>
          <div>
            <dt className="muted">Volunteers</dt>
            <dd className="font-semibold">{(volunteers.data ?? []).map((v) => name(v.profile_id)).join(", ") || "None yet"}</dd>
          </div>
          <div>
            <dt className="muted">Deadline</dt>
            <dd className="font-semibold">{g.kind === "weekly" ? `Every week (${year.weekly_target} of 52)` : g.kind === "monthly" ? `Every month (${year.monthly_target} of 12)` : fmtDate(g.deadline)}</dd>
          </div>
          <div>
            <dt className="muted">Approval</dt>
            <dd className="font-semibold">{g.requires_approval ? "Leadership approves" : "Not required"}</dd>
          </div>
        </dl>
        {(g.completion_requirements || g.kind === "weekly" || g.kind === "monthly") && (
          <p className="text-sm">
            <strong>To complete:</strong> {g.completion_requirements}
            {/* The target always comes from the year's settings, so changing it updates every goal. */}
            {g.kind === "weekly" && ` Target: ${year.weekly_target} of 52 weeks.`}
            {g.kind === "monthly" && ` Target: ${year.monthly_target} of 12 months.`}
          </p>
        )}
        {g.evidence_types.length > 0 && <p className="text-sm"><strong>Accepted evidence:</strong> {g.evidence_types.join(", ")}</p>}
      </section>

      <section className="card space-y-3" aria-labelledby="progress-h">
        <div className="flex items-center justify-between">
          <h3 id="progress-h" className="h2">Progress</h3>
          <span className="font-semibold">{progress.label}</span>
        </div>
        <ProgressBar value={progress.fraction} label={`Progress: ${progress.label}`} />

        {g.kind === "checklist" && (
          <ul className="space-y-1">
            {(milestones.data ?? []).map((m) => (
              <li key={m.id}>
                <form action={toggleMilestone}>
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="done" value={m.done ? "false" : "true"} />
                  <button
                    className="flex min-h-tap w-full items-center gap-3 rounded-lg border px-3 text-left disabled:opacity-70"
                    style={{ borderColor: "var(--border)" }}
                    disabled={!canContribute || locked}
                    aria-pressed={m.done}
                  >
                    <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded border-2 ${m.done ? "border-ok bg-ok text-white" : "border-current"}`}>
                      {m.done ? "✓" : ""}
                    </span>
                    <span className={m.done ? "line-through opacity-80" : ""}>{m.label}</span>
                    {m.done && m.done_by && canSeePrivate && <span className="ml-auto text-xs muted">{name(m.done_by)}</span>}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}

        {g.kind === "counter" && (
          <>
            {canContribute && !locked && (
              <form action={addCounterEntry} className="grid grid-cols-[1fr_2fr_auto] items-end gap-2">
                <Hidden />
                <div>
                  <label className="label" htmlFor="amount">Amount</label>
                  <input className="input" id="amount" name="amount" type="number" step="any" inputMode="decimal" required />
                </div>
                <div>
                  <label className="label" htmlFor="cnote">Note</label>
                  <input className="input" id="cnote" name="note" maxLength={1000} placeholder={g.sensitive ? "Counts only, no names" : "What happened?"} />
                </div>
                <button className="btn-primary">Add</button>
              </form>
            )}
            <ul className="divide-y text-sm" style={{ borderColor: "var(--border)" }}>
              {((counters.data ?? []) as { id: string; amount: number; note: string | null; by: string; at: string }[]).map((c) => (
                <li key={c.id} className="flex justify-between py-1.5">
                  <span>
                    +{Number(c.amount)} {c.note ? `· ${c.note}` : ""}
                  </span>
                  <span className="muted">{g.sensitive ? "" : name(c.by)} {fmtDate(c.at)}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        {(g.kind === "weekly" || g.kind === "monthly") && (
          <PeriodGrid
            kind={g.kind}
            done={canSeePrivate ? periodsDone : loggedPublic}
            current={currentPeriod(g.kind, year.year, asOf)}
            canLog={canContribute && !locked}
            back={back}
            goalId={g.id}
            pace={recurringPace(g.kind, g.loggedPeriods, settings, asOf)}
          />
        )}
      </section>

      <section className="card space-y-3" aria-labelledby="actions-h">
        <h3 id="actions-h" className="h2">Actions</h3>
        <div className="flex flex-wrap gap-2">
          {canContribute && g.assignee_type === "team" && (
            <form action={volunteer}>
              <Hidden />
              {isVolunteer && <input type="hidden" name="leave" value="1" />}
              <button className={isVolunteer ? "btn-ghost" : "btn-gold"}>{isVolunteer ? "Step back" : "Volunteer"}</button>
            </form>
          )}
          {canLead && (g.status === "active" || g.status === "returned") && (
            <form action={submitGoal} className="flex flex-wrap gap-2">
              <Hidden />
              <button className="btn-primary" disabled={!submittable} aria-describedby="submit-hint">Submit for review</button>
              {!submittable && <p id="submit-hint" className="w-full text-xs muted">Available once the target is reached.</p>}
            </form>
          )}
          {viewer.isAdmin && g.status === "approved" && (
            <form action={reopenGoal}>
              <Hidden />
              <button className="btn-ghost">Reopen</button>
            </form>
          )}
        </div>

        {viewer.isAdmin && g.status === "submitted" && (
          <form action={reviewGoal} className="space-y-2 rounded-lg border-2 border-[#6d28d9] p-3">
            <Hidden />
            <label className="label" htmlFor="review-note">Leadership review note (required to return)</label>
            <textarea className="input" id="review-note" name="note" rows={2} maxLength={2000} />
            <div className="flex gap-2">
              <button className="btn btn-ok" name="decision" value="approved">✓ Approve</button>
              <button className="btn-danger" name="decision" value="returned">Return with note</button>
            </div>
          </form>
        )}

        {canLead && (
          <details>
            <summary className="btn-ghost cursor-pointer">Assign</summary>
            <form action={assignGoal} className="mt-2 flex gap-2">
              <Hidden />
              <label className="sr-only" htmlFor="assignee">Assignee</label>
              <select className="input" id="assignee" name="profile" defaultValue={g.assignee_profile_id ?? ""}>
                <option value="">Whole team</option>
                {groupMembers.map((p) => (
                  <option key={p!.id} value={p!.id}>{p!.full_name}</option>
                ))}
              </select>
              <button className="btn-primary">Save</button>
            </form>
          </details>
        )}

        {viewer.isAdmin ? (
          <details>
            <summary className="btn-ghost cursor-pointer">Edit goal</summary>
            <form action={editGoal} className="mt-2 grid gap-2">
              <Hidden />
              <Field label="Title" name="title" defaultValue={g.title} required />
              <Field label="Description" name="description" defaultValue={g.description ?? ""} textarea />
              <Field label="Why it matters" name="why_it_matters" defaultValue={g.why_it_matters ?? ""} textarea />
              <Field label="Completion requirements" name="completion_requirements" defaultValue={g.completion_requirements ?? ""} textarea />
              {g.kind === "counter" && <Field label="Target" name="target" type="number" defaultValue={String(g.target ?? "")} />}
              {g.kind === "counter" && <Field label="Unit" name="unit" defaultValue={g.unit ?? ""} />}
              {g.kind !== "weekly" && g.kind !== "monthly" && <Field label="Deadline" name="deadline" type="date" defaultValue={g.deadline ?? ""} />}
              <Field label="Accepted evidence (comma separated)" name="evidence_types" defaultValue={g.evidence_types.join(", ")} />
              <label className="flex min-h-tap items-center gap-2">
                <input type="checkbox" name="sensitive" defaultChecked={g.sensitive} className="h-5 w-5" /> Sensitive goal (counts only)
              </label>
              <button className="btn-primary">Save goal</button>
            </form>
          </details>
        ) : (
          viewer.leaderOf.includes(groupId) && (
            <details>
              <summary className="btn-ghost cursor-pointer">Propose a change</summary>
              <form action={proposeChange} className="mt-2 grid gap-2">
                <Hidden />
                <Field label="New title (optional)" name="title" />
                {g.kind === "counter" && <Field label="New target (optional)" name="target" type="number" />}
                {g.deadline && <Field label="New deadline (optional)" name="deadline" type="date" />}
                <Field label="Why?" name="reason" textarea required />
                <button className="btn-primary">Send to leadership</button>
              </form>
            </details>
          )
        )}

        {viewer.isAdmin && (proposals.data ?? []).length > 0 && (
          <div className="space-y-2">
            <h4 className="font-semibold">Proposed changes</h4>
            {(proposals.data ?? []).map((p) => (
              <div key={p.id} className="rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)" }}>
                <p>
                  {name(p.proposed_by)}: <code>{JSON.stringify(p.changes)}</code> — {p.reason}
                </p>
                <form action={decideProposal} className="mt-1 flex gap-2">
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn-primary" name="accept" value="1">Accept</button>
                  <button className="btn-ghost" name="accept" value="0">Decline</button>
                </form>
              </div>
            ))}
          </div>
        )}
      </section>

      {canSeePrivate ? (
        <>
          <section className="card space-y-3" aria-labelledby="evidence-h">
            <h3 id="evidence-h" className="h2">Evidence</h3>
            {ev.length === 0 && <p className="text-sm muted">No evidence uploaded yet.</p>}
            <ul className="grid grid-cols-2 gap-2">
              {ev.map((e) => (
                <li key={e.id} className="rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)" }}>
                  {e.kind === "photo" && urlFor(e.storage_path) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urlFor(e.storage_path)} alt={e.note || `Evidence photo: ${e.file_name}`} className="mb-1 aspect-video w-full rounded object-cover" />
                  ) : null}
                  <a href={urlFor(e.storage_path)} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                    {e.file_name}
                  </a>
                  <p className="text-xs muted">{name(e.uploaded_by)} · {fmtDate(e.at)}</p>
                  {(viewer.isAdmin || e.uploaded_by === viewer.profile.id) && (
                    <form action={deleteEvidence}>
                      <input type="hidden" name="back" value={back} />
                      <input type="hidden" name="id" value={e.id} />
                      <button className="text-xs underline">Remove</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {canContribute && (
              <form action={uploadEvidence} className="grid gap-2">
                <Hidden />
                <label className="label" htmlFor="file">Upload photo, video or document</label>
                <input
                  className="input"
                  id="file"
                  name="file"
                  type="file"
                  required
                  accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime,application/pdf,.docx,.xlsx,.txt"
                />
                <label className="label" htmlFor="enote">Caption</label>
                <input className="input" id="enote" name="note" maxLength={1000} />
                <p className="text-xs muted">Max 25 MB (photos 12 MB). Photo location data is removed automatically.</p>
                <button className="btn-primary">Upload</button>
              </form>
            )}
          </section>

          <section className="card space-y-3" aria-labelledby="comments-h">
            <h3 id="comments-h" className="h2">Comments & feedback</h3>
            <ul className="space-y-2">
              {((comments.data ?? []) as { id: string; author_id: string; body: string; at: string }[]).map((c) => (
                <li key={c.id} className="rounded-lg bg-black/5 p-2 text-sm dark:bg-white/5">
                  <p className="font-semibold">{name(c.author_id)} <span className="font-normal muted">· {fmtDate(c.at)}</span></p>
                  <p>{c.body}</p>
                </li>
              ))}
            </ul>
            {canContribute && (
              <form action={addComment} className="grid gap-2">
                <Hidden />
                <label className="label" htmlFor="body">Add a comment</label>
                <textarea className="input" id="body" name="body" rows={2} maxLength={2000} required />
                <button className="btn-primary justify-self-start">Post</button>
              </form>
            )}
          </section>

          <section className="card" aria-labelledby="reviews-h">
            <h3 id="reviews-h" className="h2">Review history</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {((reviews.data ?? []) as { id: string; decision: string; note: string | null; reviewer_id: string; at: string }[]).map((r) => (
                <li key={r.id}>
                  <span className={`chip ${r.decision === "approved" ? "tone-green" : "tone-red"}`}>{r.decision === "approved" ? "✓ Approved" : "Returned"}</span>{" "}
                  {fmtDate(r.at)} by {name(r.reviewer_id)}
                  {r.note ? ` — “${r.note}”` : ""}
                </li>
              ))}
              {(reviews.data ?? []).length === 0 && <li className="muted">No reviews yet.</li>}
            </ul>
          </section>
        </>
      ) : (
        <p className="text-sm muted">Evidence, comments and review history are visible to members of {board.group.name} and leadership.</p>
      )}
    </PanelShell>
  );
}

function Field({ label, name, defaultValue, type = "text", textarea, required }: { label: string; name: string; defaultValue?: string; type?: string; textarea?: boolean; required?: boolean }) {
  const id = `f-${name}`;
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {textarea ? (
        <textarea className="input" id={id} name={name} defaultValue={defaultValue} rows={2} required={required} />
      ) : (
        <input className="input" id={id} name={name} type={type} defaultValue={defaultValue} required={required} step={type === "number" ? "any" : undefined} />
      )}
    </div>
  );
}

function PeriodGrid({
  kind,
  done,
  current,
  canLog,
  back,
  goalId,
  pace,
}: {
  kind: "weekly" | "monthly";
  done: Set<number>;
  current: number;
  canLog: boolean;
  back: string;
  goalId: string;
  pace: ReturnType<typeof recurringPace>;
}) {
  const total = kind === "weekly" ? 52 : 12;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return (
    <div className="space-y-2">
      <p className="text-sm">
        {pace.done} logged · {pace.elapsed} {kind === "weekly" ? "weeks" : "months"} elapsed · need {Math.floor(pace.expected)} to be on pace ·{" "}
        <strong>{pace.onPace ? "On pace" : "Behind pace"}</strong>
        {pace.unreachable && <strong className="text-red-700 dark:text-red-400"> · target can no longer be reached this year</strong>}
      </p>
      <form action={togglePeriod}>
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="goal" value={goalId} />
        <fieldset>
          <legend className="sr-only">Tap a {kind === "weekly" ? "week" : "month"} to log it or undo it</legend>
          <div className={`grid gap-1 ${kind === "weekly" ? "grid-cols-6 sm:grid-cols-13" : "grid-cols-4 sm:grid-cols-6"}`}>
            {Array.from({ length: total }, (_, i) => i + 1).map((p) => {
              const isDone = done.has(p);
              const future = p > current;
              return (
                <button
                  key={p}
                  name="period"
                  value={p}
                  disabled={!canLog || future}
                  aria-pressed={isDone}
                  aria-label={`${kind === "weekly" ? `Week ${p}` : months[p - 1]}: ${isDone ? "logged" : future ? "not yet" : "not logged"}`}
                  className={`min-h-tap rounded-md text-xs font-semibold ${isDone ? "st-completed" : future ? "opacity-40" : "border"} disabled:cursor-not-allowed`}
                  style={!isDone ? { borderColor: "var(--border)" } : undefined}
                >
                  {isDone ? "✓" : kind === "weekly" ? p : months[p - 1]}
                </button>
              );
            })}
          </div>
        </fieldset>
      </form>
      {canLog && <p className="text-xs muted">Tap a period to log it; tap again to undo. Logging one period never completes the square.</p>}
    </div>
  );
}

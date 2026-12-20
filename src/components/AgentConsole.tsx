"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hunks, lineDiff } from "@/lib/agents/diff";

type Agent = { slug: string; name: string; description: string; model: string; apiModel: string; personality: string };
type Turn = { role: "user" | "assistant"; content: string };
type PublicJob = {
  id: string;
  status: "queued" | "running" | "done" | "error";
  steps: string[];
  reply?: string;
  error?: string;
  proposal?: {
    summary: string;
    commitMessage: string;
    status: "pending" | "approved" | "rejected" | "conflict" | "failed";
    commit?: { sha: string; url: string };
    note?: string;
    files: { path: string; before: string | null; after: string | null }[];
  };
};

const HEADERS = { "Content-Type": "application/json", "X-Agent-Console": "1" };

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { credentials: "same-origin", ...init, headers: { ...HEADERS, ...(init?.headers ?? {}) } });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export function AgentConsole({ agents }: { agents: Agent[] }) {
  const [state, setState] = useState<"loading" | "locked" | "open" | "forbidden" | "unavailable">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api("/api/agent/login").then(({ ok, status, data }) => {
      if (status === 404) setState("unavailable");
      else if (status === 403) setState("forbidden");
      else if (ok) setState(data.unlocked ? "open" : "locked");
      else setState("unavailable");
    });
  }, []);

  return (
    <div className="space-y-4">
      <section aria-labelledby="agents-h">
        <h2 id="agents-h" className="h2 mb-2">Agents ({agents.length})</h2>
        <p className="mb-2 text-sm muted">From <code>.claude/agents</code> in the repository.</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((a) => (
            <li key={a.slug} className="card">
              <p className="font-display text-lg font-bold uppercase">{a.name}</p>
              <p className="text-xs"><span className="chip bg-navy text-white">{a.model}</span> <span className="muted">{a.apiModel}</span></p>
              <p className="mt-1 text-sm"><strong>Personality:</strong> {a.personality}</p>
              <p className="mt-1 text-xs muted">{a.description}</p>
            </li>
          ))}
          {agents.length === 0 && <li className="muted">No agents found. Add Markdown files to .claude/agents and redeploy.</li>}
        </ul>
      </section>

      {state === "loading" && <p className="muted" role="status">Checking console access…</p>}
      {state === "unavailable" && (
        <p className="card tone-yellow" role="status">
          The console functions are not reachable. They run as Netlify Functions: use the deployed site, or <code>netlify dev</code> locally.
        </p>
      )}
      {state === "forbidden" && <p className="card tone-red" role="alert">Only GovernMen and technical admins can use the Agent Console.</p>}
      {state === "locked" && <Unlock onOpen={() => setState("open")} error={error} setError={setError} />}
      {state === "open" && <Chat agents={agents} onLocked={() => setState("locked")} />}
    </div>
  );
}

function Unlock({ onOpen, error, setError }: { onOpen: () => void; error: string | null; setError: (e: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card max-w-md space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const password = String(new FormData(e.currentTarget).get("password") ?? "");
        const { ok, status, data } = await api("/api/agent/login", { method: "POST", body: JSON.stringify({ password }) });
        setBusy(false);
        if (ok) onOpen();
        else setError(status === 429 ? "Too many attempts. Wait a minute." : data.error ?? "Could not unlock.");
      }}
    >
      <h2 className="h2">Unlock the console</h2>
      <p className="text-sm muted">A second password protects the agents, which can propose code changes. Ask the technical admin.</p>
      <div>
        <label className="label" htmlFor="agent-pw">Console password</label>
        <input className="input" id="agent-pw" name="password" type="password" autoComplete="current-password" required />
      </div>
      {error && <p className="tone-red rounded p-2 text-sm" role="alert">{error}</p>}
      <button className="btn-gold" disabled={busy}>{busy ? "Checking…" : "Unlock"}</button>
    </form>
  );
}

function Chat({ agents, onLocked }: { agents: Agent[]; onLocked: () => void }) {
  const [slug, setSlug] = useState(agents[0]?.slug ?? "");
  const [history, setHistory] = useState<Turn[]>([]);
  const [job, setJob] = useState<PublicJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = `agent-chat:${slug}`;

  useEffect(() => {
    try {
      setHistory(JSON.parse(sessionStorage.getItem(key) ?? "[]"));
    } catch {
      setHistory([]);
    }
    setJob(null);
    setError(null);
  }, [key]);
  useEffect(() => sessionStorage.setItem(key, JSON.stringify(history)), [key, history]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const poll = useCallback(
    async (id: string) => {
      const { ok, status, data } = await api(`/api/agent/job?id=${id}`);
      if (status === 401) return onLocked();
      if (!ok) { setError(data.error ?? "Lost track of the job."); setBusy(false); return; }
      setJob(data);
      if (data.status === "done" || data.status === "error") {
        setBusy(false);
        if (data.reply) setHistory((h) => [...h, { role: "assistant", content: data.reply }]);
        if (data.error) setError(data.error);
        return;
      }
      timer.current = setTimeout(() => poll(id), 2500);
    },
    [onLocked],
  );

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get("message") ?? "").trim();
    if (!text) return;
    const next = [...history, { role: "user" as const, content: text }].slice(-40);
    setHistory(next);
    setBusy(true);
    setError(null);
    setJob(null);
    form.reset();
    const { ok, status, data } = await api("/api/agent/chat", { method: "POST", body: JSON.stringify({ agent: slug, history: next }) });
    if (status === 401) return onLocked();
    if (!ok) { setBusy(false); setError(status === 429 && !data.error ? "Slow down: too many requests. Wait a minute." : data.error ?? "Could not start."); return; }
    poll(data.jobId);
  }

  async function decide(action: "approve" | "reject") {
    if (!job) return;
    if (action === "approve" && !confirm("Commit these changes to GitHub and redeploy the app?")) return;
    setBusy(true);
    const { ok, data } = await api("/api/agent/approve", { method: "POST", body: JSON.stringify({ jobId: job.id, action }) });
    setBusy(false);
    if (data.proposal) setJob(data);
    if (!ok) setError(data.error ?? data.proposal?.note ?? "Failed.");
  }

  const agent = agents.find((a) => a.slug === slug);
  return (
    <section className="card space-y-3" aria-labelledby="chat-h">
      <div className="flex flex-wrap items-end gap-2">
        <h2 id="chat-h" className="h2 mr-auto">Chat</h2>
        <div>
          <label className="label" htmlFor="agent-pick">Agent</label>
          <select id="agent-pick" className="input w-auto" value={slug} onChange={(e) => setSlug(e.target.value)} disabled={busy}>
            {agents.map((a) => <option key={a.slug} value={a.slug}>{a.name} ({a.model})</option>)}
          </select>
        </div>
        <button type="button" className="btn-ghost" onClick={() => { setHistory([]); setJob(null); }} disabled={busy}>New chat</button>
        <button type="button" className="btn-ghost" onClick={async () => { await api("/api/agent/login", { method: "DELETE" }); onLocked(); }}>Lock</button>
      </div>
      {agent && <p className="text-sm muted">{agent.personality}</p>}

      <ol className="max-h-[50vh] space-y-2 overflow-y-auto" aria-live="polite" aria-label="Conversation">
        {history.map((t, i) => (
          <li key={i} className={`rounded-lg p-3 text-sm whitespace-pre-wrap break-words ${t.role === "user" ? "ml-6 bg-marksmen/10" : "mr-6 bg-black/5 dark:bg-white/5"}`}>
            <span className="sr-only">{t.role === "user" ? "You" : agent?.name}: </span>
            {t.content}
          </li>
        ))}
      </ol>

      {busy && job && (
        <div role="status" className="text-sm">
          <p className="font-semibold">Working… <span className="muted">(long jobs can take several minutes)</span></p>
          <ul className="list-disc pl-5 muted">{job.steps.slice(-5).map((s, i) => <li key={i}>{s}</li>)}</ul>
        </div>
      )}
      {busy && !job && <p role="status" className="text-sm muted">Starting…</p>}
      {error && <p className="tone-red rounded p-2 text-sm" role="alert">{error}</p>}

      {job?.proposal && <ProposalView p={job.proposal} busy={busy} onDecide={decide} />}

      <form onSubmit={send} className="space-y-2">
        <label className="label" htmlFor="msg">Message</label>
        <textarea id="msg" name="message" className="input" rows={3} maxLength={20000} placeholder="e.g. Add a 'Streak' stat to the My Group page" disabled={busy} required />
        <button className="btn-primary" disabled={busy}>Send</button>
      </form>
    </section>
  );
}

function ProposalView({ p, busy, onDecide }: { p: NonNullable<PublicJob["proposal"]>; busy: boolean; onDecide: (a: "approve" | "reject") => void }) {
  return (
    <div className="rounded-xl border-2 border-gold p-3 space-y-3">
      <h3 className="font-display text-lg font-bold uppercase">Proposed change: {p.status}</h3>
      <p className="whitespace-pre-wrap text-sm">{p.summary}</p>
      <p className="text-xs"><strong>Commit:</strong> <code>{p.commitMessage.split("\n")[0]}</code></p>
      {p.files.map((f) => (
        <details key={f.path} open={p.files.length <= 3}>
          <summary className="cursor-pointer font-mono text-sm">{f.after === null ? "🗑 " : f.before === null ? "✚ " : "✎ "}{f.path}</summary>
          <pre className="mt-1 max-h-80 overflow-auto rounded bg-black/5 p-2 text-xs dark:bg-white/5">
            {hunks(lineDiff(f.before ?? "", f.after ?? "")).map((l, i) => (
              <div key={i} className={l.op === "+" ? "bg-green-500/20" : l.op === "-" ? "bg-red-500/20" : l.op === "…" ? "italic muted" : ""}>
                {l.op === "…" ? `… ${l.text}` : `${l.op} ${l.text}`}
              </div>
            ))}
          </pre>
        </details>
      ))}
      {p.note && <p className="text-sm" role="status">{p.note}</p>}
      {p.commit && <p className="text-sm"><a className="underline" href={p.commit.url} target="_blank" rel="noopener noreferrer">View commit {p.commit.sha.slice(0, 7)} on GitHub</a></p>}
      {p.status === "pending" && (
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-ok" onClick={() => onDecide("approve")} disabled={busy}>✓ Approve & deploy</button>
          <button className="btn-ghost" onClick={() => onDecide("reject")} disabled={busy}>Reject</button>
        </div>
      )}
    </div>
  );
}

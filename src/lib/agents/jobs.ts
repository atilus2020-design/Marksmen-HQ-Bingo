/** Agent job state in Netlify Blobs (strong consistency). Server-side only. */
import { getStore } from "@netlify/blobs";
import type { FileChange } from "./policy";

export type ChatTurn = { role: "user" | "assistant"; content: string };

export interface Proposal {
  summary: string;
  commitMessage: string;
  files: (FileChange & { before: string | null; baseSha: string | null })[];
  status: "pending" | "approved" | "rejected" | "conflict" | "failed";
  commit?: { sha: string; url: string };
  decidedAt?: string;
  note?: string;
}

export interface Job {
  id: string;
  agent: string;
  status: "queued" | "running" | "done" | "error";
  attempts: number;
  history: ChatTurn[];
  steps: string[];
  reply?: string;
  proposal?: Proposal;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

const store = () => getStore({ name: "agent-console", consistency: "strong" });

export async function getJob(id: string): Promise<Job | null> {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  return ((await store().get(`job/${id}`, { type: "json" })) as Job | null) ?? null;
}

export async function saveJob(job: Job): Promise<void> {
  job.updatedAt = new Date().toISOString();
  await store().setJSON(`job/${job.id}`, job);
}

/** Increment and return today's job count (global cost guard). */
export async function bumpDailyCount(): Promise<number> {
  const key = `count/${new Date().toISOString().slice(0, 10)}`;
  const s = store();
  const n = (((await s.get(key, { type: "json" })) as number | null) ?? 0) + 1;
  await s.setJSON(key, n);
  return n;
}

/** What the browser may see: no internal fields. */
export function publicJob(j: Job) {
  return {
    id: j.id,
    agent: j.agent,
    status: j.status,
    steps: j.steps.slice(-20),
    reply: j.reply,
    error: j.error,
    proposal: j.proposal && {
      summary: j.proposal.summary,
      commitMessage: j.proposal.commitMessage,
      status: j.proposal.status,
      commit: j.proposal.commit,
      note: j.proposal.note,
      files: j.proposal.files.map((f) => ({ path: f.path, before: f.before, after: f.content })),
    },
    updatedAt: j.updatedAt,
  };
}

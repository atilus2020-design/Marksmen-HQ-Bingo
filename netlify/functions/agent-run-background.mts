import type { Config } from "@netlify/functions";
import { getJob, saveJob } from "../../src/lib/agents/jobs";
import { findAgent } from "../../src/lib/agents/registry";
import { runAgent } from "../../src/lib/agents/runner";
import { verifyInternal } from "../../src/lib/agents/session";

/**
 * Background function: up to 15 minutes. Netlify returns 202 to the caller at once.
 * Netlify retries a failed background invocation (after ~1 and ~2 minutes), so this is
 * idempotent: finished jobs are skipped and attempts are capped.
 */
export default async (req: Request) => {
  const { jobId } = ((await req.json().catch(() => ({}))) ?? {}) as { jobId?: string };
  if (!jobId || !verifyInternal(jobId, req.headers.get("x-internal-signature"))) return;
  const job = await getJob(jobId);
  if (!job || job.status === "done" || job.status === "error") return;
  if (job.attempts >= 2) {
    job.status = "error";
    job.error = "The agent failed twice. Please try again.";
    await saveJob(job);
    return;
  }
  const agent = findAgent(job.agent);
  if (!agent) return;
  job.attempts += 1;
  job.status = "running";
  job.steps.push(`Thinking (${agent.name})`);
  await saveJob(job);
  try {
    const result = await runAgent(agent, job, async (s) => {
      job.steps.push(s);
      await saveJob(job);
    });
    job.reply = result.reply;
    if (result.proposal) job.proposal = { ...result.proposal, status: "pending" };
    job.status = "done";
    job.steps.push(result.proposal ? "Waiting for your approval" : "Done");
  } catch (e) {
    // Log the message only: never log request headers or env.
    console.error("agent job failed", jobId, e instanceof Error ? e.message : e);
    job.status = job.attempts >= 2 ? "error" : "queued";
    job.error = job.status === "error" ? "The agent hit an error. Please try again." : undefined;
    await saveJob(job);
    if (job.status === "queued") throw e; // let Netlify retry
    return;
  }
  await saveJob(job);
};

export const config: Config = { path: "/api/agent/run", method: "POST", background: true };

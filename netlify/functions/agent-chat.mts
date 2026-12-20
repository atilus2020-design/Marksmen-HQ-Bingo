import type { Config } from "@netlify/functions";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { guard, json } from "../../src/lib/agents/guard";
import { bumpDailyCount, saveJob, type Job } from "../../src/lib/agents/jobs";
import { findAgent } from "../../src/lib/agents/registry";
import { internalSignature } from "../../src/lib/agents/session";

const body = z.object({
  agent: z.string().regex(/^[a-z0-9-]+$/),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(20_000) }))
    .min(1)
    .max(40)
    .refine((h) => h[h.length - 1].role === "user", "The last message must be yours."),
});

/**
 * Starts an agent job and returns immediately (well inside the synchronous-function limit).
 * The slow part runs in the background function; the browser polls /api/agent/job.
 */
export default async (req: Request) => {
  const denied = await guard(req, { mutating: true });
  if (denied) return denied;
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: "ANTHROPIC_API_KEY is not configured on Netlify." }, 503);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Bad request" }, 400);
  const agent = findAgent(parsed.data.agent);
  if (!agent) return json({ error: "Unknown agent." }, 404);

  const limit = Number(process.env.AGENT_DAILY_JOB_LIMIT ?? 60);
  if ((await bumpDailyCount()) > limit) return json({ error: `Daily limit of ${limit} agent requests reached. Try again tomorrow.` }, 429);

  const now = new Date().toISOString();
  const job: Job = { id: randomUUID(), agent: agent.slug, status: "queued", attempts: 0, history: parsed.data.history, steps: ["Queued"], createdAt: now, updatedAt: now };
  await saveJob(job);

  // Kick off the background function (returns 202 immediately).
  const origin = new URL(req.url).origin;
  const res = await fetch(`${origin}/api/agent/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Internal-Signature": internalSignature(job.id) },
    body: JSON.stringify({ jobId: job.id }),
  });
  if (!res.ok && res.status !== 202) {
    job.status = "error";
    job.error = "Could not start the agent.";
    await saveJob(job);
    return json({ error: job.error }, 502);
  }
  return json({ jobId: job.id }, 202);
};

export const config: Config = {
  path: "/api/agent/chat",
  method: "POST",
  rateLimit: { windowLimit: 6, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

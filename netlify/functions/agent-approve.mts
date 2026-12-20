import type { Config } from "@netlify/functions";
import { z } from "zod";
import { appRole, guard, json } from "../../src/lib/agents/guard";
import { commitFiles, currentShas } from "../../src/lib/agents/github";
import { getJob, publicJob, saveJob } from "../../src/lib/agents/jobs";
import { validateProposal } from "../../src/lib/agents/policy";

const body = z.object({ jobId: z.string().uuid(), action: z.enum(["approve", "reject"]) });

/**
 * The ONLY code path that writes to GitHub. Runs after a human clicks Approve:
 * re-validates every path against the allow-list, refuses if any file changed since the
 * proposal (no silent overwrites), commits atomically, then triggers a Netlify build hook.
 */
export default async (req: Request) => {
  const denied = await guard(req, { mutating: true });
  if (denied) return denied;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Bad request" }, 400);
  const job = await getJob(parsed.data.jobId);
  if (!job?.proposal) return json({ error: "No proposal to decide." }, 404);
  if (job.proposal.status !== "pending") return json({ error: `Already ${job.proposal.status}.` }, 409);
  const who = await appRole(req);

  if (parsed.data.action === "reject") {
    job.proposal.status = "rejected";
    job.proposal.decidedAt = new Date().toISOString();
    await saveJob(job);
    return json(publicJob(job));
  }

  const files = job.proposal.files.map((f) => ({ path: f.path, content: f.content }));
  const errors = validateProposal(files);
  if (errors.length) {
    job.proposal.status = "failed";
    job.proposal.note = errors.join(" ");
    await saveJob(job);
    return json({ error: job.proposal.note }, 422);
  }
  const shas = await currentShas(files.map((f) => f.path));
  const stale = job.proposal.files.filter((f) => shas[f.path] !== f.baseSha).map((f) => f.path);
  if (stale.length) {
    job.proposal.status = "conflict";
    job.proposal.note = `These files changed since the agent read them: ${stale.join(", ")}. Ask the agent again.`;
    await saveJob(job);
    return json({ error: job.proposal.note }, 409);
  }
  try {
    const message = `${job.proposal.commitMessage}\n\nProposed by agent "${job.agent}" in the Marksmen HQ Agent Console and approved by profile ${who?.profileId ?? "unknown"}.`;
    job.proposal.commit = await commitFiles(files, message);
    job.proposal.status = "approved";
    job.proposal.decidedAt = new Date().toISOString();
    const hook = process.env.NETLIFY_BUILD_HOOK_URL;
    if (hook && /^https:\/\/api\.netlify\.com\/build_hooks\/[a-f0-9]+$/.test(hook)) {
      await fetch(`${hook}?trigger_title=${encodeURIComponent(`Agent ${job.agent}: ${job.proposal.commitMessage.split("\n")[0]}`)}`, { method: "POST" }).catch(() => {});
      job.proposal.note = "Committed. A new Netlify deploy has been triggered.";
    } else {
      job.proposal.note = "Committed. Netlify redeploys automatically if continuous deployment is on for this branch.";
    }
  } catch (e) {
    console.error("approve failed", job.id, e instanceof Error ? e.message : e);
    job.proposal.status = "failed";
    job.proposal.note = "GitHub refused the commit. Check the token permissions and branch protection.";
  }
  await saveJob(job);
  return json(publicJob(job), job.proposal.status === "approved" ? 200 : 502);
};

export const config: Config = {
  path: "/api/agent/approve",
  method: "POST",
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

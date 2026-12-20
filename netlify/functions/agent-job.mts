import type { Config } from "@netlify/functions";
import { guard, json } from "../../src/lib/agents/guard";
import { getJob, publicJob, saveJob } from "../../src/lib/agents/jobs";

/** GET /api/agent/job?id=… → job status, steps, reply and any proposal (polled by the UI). */
export default async (req: Request) => {
  const denied = await guard(req, { mutating: false });
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const job = await getJob(id);
  if (!job) return json({ error: "Not found" }, 404);
  // A background function is hard-killed at 15 minutes without a chance to save. Retries
  // add ~3 minutes, so a job silent for 20 minutes is dead: say so instead of spinning forever.
  if ((job.status === "running" || job.status === "queued") && Date.now() - Date.parse(job.updatedAt) > 20 * 60 * 1000) {
    job.status = "error";
    job.error = "The agent ran out of time (15-minute limit). Try a smaller request.";
    await saveJob(job);
  }
  return json(publicJob(job));
};

export const config: Config = {
  path: "/api/agent/job",
  method: "GET",
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

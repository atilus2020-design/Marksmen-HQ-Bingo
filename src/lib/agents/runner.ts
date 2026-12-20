/**
 * The agent loop. Runs inside the Netlify BACKGROUND function (15-minute limit), never in
 * the browser and never in a synchronous function (30–60 s limit).
 *
 * The agent can only: list repository files, read files, and PROPOSE changes.
 * It cannot commit. Commits happen in agent-approve after a human clicks Approve.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlockParam, BetaMessageParam, BetaTool, BetaToolResultBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import type { AgentDef } from "./registry";
import { listFiles, readFile } from "./github";
import { MAX_FILES_PER_PROPOSAL, normalizePath, validateProposal } from "./policy";
import type { Job, Proposal } from "./jobs";

const MAX_TURNS = 24;
const SOFT_DEADLINE_MS = 12 * 60 * 1000; // stop well before the 15-minute background limit

const TOOLS: BetaTool[] = [
  {
    name: "list_files",
    description: "List file paths in the repository whose path starts with the given prefix (e.g. 'src/app/', 'docs/'). Use an empty string for the whole repo.",
    input_schema: { type: "object", properties: { prefix: { type: "string" } }, required: ["prefix"], additionalProperties: false },
    strict: true,
    eager_input_streaming: true,
  },
  {
    name: "read_file",
    description: "Read one file from the repository's deployed branch. Returns its full text, or a not-found message.",
    input_schema: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false },
    strict: true,
    eager_input_streaming: true,
  },
  {
    name: "propose_changes",
    description:
      "Propose code changes for human review. Give the COMPLETE new content of every file you change (not a patch). Set delete=true (and content='') to delete a file. Call this at most once, at the end, after reading every file you change. Nothing is committed until a human approves.",
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "Plain-language summary for the reviewer: what changes and why, and how to test it." },
        commit_message: { type: "string", description: "Conventional, imperative commit subject (≤ 72 chars), optional body after a blank line." },
        files: {
          type: "array",
          items: {
            type: "object",
            properties: { path: { type: "string" }, content: { type: "string" }, delete: { type: "boolean" } },
            required: ["path", "content", "delete"],
            additionalProperties: false,
          },
        },
      },
      required: ["summary", "commit_message", "files"],
      additionalProperties: false,
    },
    strict: true,
    eager_input_streaming: true,
  },
];

// Validate every tool input ourselves: streamed (eager) inputs can arrive truncated.
const listInput = z.object({ prefix: z.string().max(300) });
const readInput = z.object({ path: z.string().min(1).max(300) });
const proposeInput = z.object({
  summary: z.string().min(1).max(8000),
  commit_message: z.string().min(3).max(2000),
  files: z.array(z.object({ path: z.string().min(1).max(300), content: z.string(), delete: z.boolean() })).min(1).max(MAX_FILES_PER_PROPOSAL),
});

const CONSOLE_RULES = `
You are working through the Marksmen HQ Agent Console, inside the deployed app.
- You can list and read repository files and propose changes with propose_changes. You cannot run commands, tests or builds.
- A human reviews your proposal and must click Approve before anything is committed. Approval triggers a redeploy, so only propose changes you are confident build and pass tests.
- You may only change: src/app, src/components, src/lib (not src/lib/agents or src/lib/supabase), docs/*.md, tests/*, public/*, new supabase/migrations/*.sql files, and README.md. Other paths will be rejected.
- Never include secrets, API keys or personal data in files.
- Read a file before you change it, and send its full new content.
- Answer in plain language suitable for a ministry volunteer. Be concise.`;

export interface RunResult {
  reply: string;
  proposal?: Omit<Proposal, "status">;
}

export async function runAgent(agent: AgentDef, job: Job, onStep: (s: string) => Promise<void>): Promise<RunResult> {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  const started = Date.now();
  const messages: BetaMessageParam[] = job.history.map((t) => ({ role: t.role, content: t.content }));
  let proposal: RunResult["proposal"];
  let finalText = "";

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (Date.now() - started > SOFT_DEADLINE_MS) {
      finalText ||= "I ran out of time for this request. Try asking for a smaller change.";
      break;
    }
    const stream = client.beta.messages.stream({
      model: agent.apiModel,
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
      cache_control: { type: "ephemeral" },
      system: `${agent.prompt}\n\nPersonality: ${agent.personality}\n${CONSOLE_RULES}`,
      tools: proposal ? TOOLS.filter((t) => t.name !== "propose_changes") : TOOLS,
      messages,
    });
    const msg = await stream.finalMessage();
    messages.push({ role: "assistant", content: msg.content as unknown as BetaContentBlockParam[] });
    const text = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
    if (text) finalText = text;

    if (msg.stop_reason === "refusal") {
      finalText = "This request was declined by the model's safety checks. Try rephrasing it.";
      break;
    }
    if (msg.stop_reason === "max_tokens") {
      finalText = (finalText ? finalText + "\n\n" : "") + "(The reply was cut off at the length limit. Ask me to continue, or request a smaller change.)";
      break;
    }
    if (msg.stop_reason !== "tool_use") break; // end_turn, stop_sequence, etc.

    const results: BetaToolResultBlockParam[] = [];
    for (const block of msg.content) {
      if (block.type !== "tool_use") continue;
      const respond = (content: string, is_error = false) => results.push({ type: "tool_result", tool_use_id: block.id, content, is_error });
      try {
        if (block.name === "list_files") {
          const p = listInput.safeParse(block.input);
          if (!p.success) { respond("INVALID_JSON: expected {prefix: string}", true); continue; }
          await onStep(`Listing ${p.data.prefix || "the repository"}`);
          const files = await listFiles(p.data.prefix);
          respond(files.length ? files.join("\n") : "(no files)");
        } else if (block.name === "read_file") {
          const p = readInput.safeParse(block.input);
          if (!p.success) { respond("INVALID_JSON: expected {path: string}", true); continue; }
          await onStep(`Reading ${p.data.path}`);
          const f = await readFile(p.data.path);
          respond(f ? f.content : `Not found: ${p.data.path}`);
        } else if (block.name === "propose_changes") {
          const p = proposeInput.safeParse(block.input);
          if (!p.success) { respond(`INVALID_JSON: ${p.error.issues[0]?.message ?? "bad input"}`, true); continue; }
          const files = p.data.files.map((f) => ({ path: normalizePath(f.path) ?? f.path, content: f.delete ? null : f.content }));
          const errors = validateProposal(files);
          if (errors.length) { respond(`Rejected by policy. Fix and call again:\n- ${errors.join("\n- ")}`, true); continue; }
          await onStep(`Preparing ${files.length} file change(s) for review`);
          const withBase = [];
          for (const f of files) {
            const cur = await readFile(f.path);
            withBase.push({ ...f, before: cur?.content ?? null, baseSha: cur?.sha ?? null });
          }
          const [subject, ...body] = p.data.commit_message.split("\n");
          proposal = { summary: p.data.summary, commitMessage: [subject.slice(0, 72), ...body].join("\n").trim(), files: withBase };
          respond("Proposal saved. A human will review it. Now give a short final answer summarising the change.");
        } else {
          respond(`Unknown tool ${block.name}`, true);
        }
      } catch (e) {
        respond(`Tool error: ${e instanceof Error ? e.message : "unknown"}`, true);
      }
    }
    messages.push({ role: "user", content: results });
  }
  return { reply: finalText || "(no reply)", proposal };
}

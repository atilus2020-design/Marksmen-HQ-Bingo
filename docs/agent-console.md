# Agent Console: overview and setup

The Agent Console (`/agents`, in the navigation for GovernMen and technical admins) lets the ministry's technical team work with the AI agents defined in `.claude/agents/` from inside the deployed app:

1. **Lists every agent** with its name, model and personality (from each file's frontmatter).
2. **Chat** with any agent. The Claude API is called **only from Netlify Functions**; the key lives in a Netlify environment variable.
3. An agent can **read the repository** and **propose code changes**. The proposal is shown as a diff. **Nothing is committed until a person clicks Approve.** Approval commits to GitHub and triggers a Netlify redeploy.

Security research and threat model: [agent-console-security.md](agent-console-security.md). Time limits and the job design: [agent-console-long-jobs.md](agent-console-long-jobs.md).

## Pieces
| Piece | File |
|---|---|
| Agent definitions | `.claude/agents/*.md` (YAML frontmatter `name`, `description`, `model`, `personality`, `tools`; body = system prompt) |
| Build step | `scripts/build-agents.mjs` → `src/generated/agents.json` (runs automatically before `dev`/`build`) |
| Page + UI | `src/app/(app)/agents/page.tsx`, `src/components/AgentConsole.tsx` |
| Password gate | `src/lib/agents/session.ts` (+ `guard.ts`, which also requires an admin/tech Supabase session) |
| Path allow-list | `src/lib/agents/policy.ts` (unit tested) |
| GitHub client | `src/lib/agents/github.ts` (read files, list tree, atomic multi-file commit) |
| Agent loop | `src/lib/agents/runner.ts` (Claude tool use: `list_files`, `read_file`, `propose_changes`) |
| Job state | `src/lib/agents/jobs.ts` (Netlify Blobs, strong consistency) |
| Endpoints | `netlify/functions/agent-login.mts` `/api/agent/login` · `agent-chat.mts` `/api/agent/chat` · `agent-run-background.mts` `/api/agent/run` (background) · `agent-job.mts` `/api/agent/job` · `agent-approve.mts` `/api/agent/approve` |

## Models
Frontmatter `model:` maps to API model IDs: `opus` or `inherit` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`; a full `claude-…` ID is used as-is. Requests use adaptive thinking, `effort: high`, streaming, prompt caching and **server-side refusal fallbacks** (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`), so a safety-classifier refusal on one model retries on a fallback model instead of failing. `stop_reason` is checked (`refusal`, `max_tokens`).

## Setup (one time, about 15 minutes)
1. **Claude API key:** create one in the Claude Console (console.anthropic.com → API keys). Set a monthly spend limit there.
2. **GitHub fine-grained token:** GitHub → Settings → Developer settings → Fine-grained tokens → Generate.
   - Resource owner: the account that owns the repo. **Repository access: Only select repositories → this one repo.**
   - Permissions: **Contents: Read and write**. Metadata: Read-only is added automatically. **Nothing else.**
   - Expiration: 90 days (max 1 year); put a calendar reminder to rotate it.
3. **Netlify environment variables** (Site configuration → Environment variables; scope them to *Functions* only, never "Builds" for secrets you don't need at build time):
   - `ANTHROPIC_API_KEY`
   - `AGENT_CONSOLE_PASSWORD`: a long passphrase (≥ 12 characters; the console stays locked otherwise)
   - `AGENT_CONSOLE_SESSION_SECRET`: 64 random hex characters (`openssl rand -hex 32`)
   - `GITHUB_TOKEN`, `GITHUB_REPO=owner/name`, `GITHUB_BRANCH=main`
   - Optional `NETLIFY_BUILD_HOOK_URL` (Site configuration → Build hooks) if continuous deployment is off for that branch
   - Optional `AGENT_DAILY_JOB_LIMIT` (default 60)
4. Redeploy. Open **Agent Console**, unlock with the password, pick an agent, chat.

## Using it
- Ask for a change in plain language ("Add a streak counter to My Group"). The agent reads files, then proposes full new file contents.
- Review the diff and the summary. **Approve & deploy** commits one atomic commit to `GITHUB_BRANCH`; **Reject** discards it.
- If a file changed in GitHub after the agent read it, approval is refused (*conflict*). Ask the agent again.
- Chats are kept in the browser tab (sessionStorage) only; job records live in Netlify Blobs.

## Adding an agent
Add `.claude/agents/<slug>.md` (lowercase, dashes) with frontmatter and a prompt; commit; the next deploy lists it. See [agent-team.md](agent-team.md). Agents cannot edit `.claude/` themselves (deny-listed).

## Local development
`next dev` does not run Netlify Functions; the console shows "functions not reachable". Use `netlify dev` (Netlify CLI) with the env vars in `.env.local`.

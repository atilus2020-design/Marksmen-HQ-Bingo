# Agent Console: long agent jobs within Netlify's time limits

## The limits (Netlify Functions)
| Kind | Limit | Notes |
|---|---|---|
| Synchronous function | **60 s** execution, not configurable (`@netlify/functions` defaults to 30 s in its typings; design for < 30 s) | The browser waits for the response |
| **Background function** | **15 min**, not configurable | Returns **202** immediately; the return value is discarded; on error Netlify **retries** (after about 1 and 2 minutes) |
| Scheduled function | 30 s | Not reachable over HTTP |

Sources: Netlify Docs, "Configuration for functions → Default values" (docs.netlify.com/build/functions/configuration/) and "Background Functions overview" (docs.netlify.com/build/functions/background-functions/). Background functions are enabled per function with `export const config = { background: true }` (or the legacy `-background` filename suffix).

A coding agent that reads several files and writes full file contents with extended thinking routinely needs **1–8 minutes**. That cannot run inside a synchronous request, and streaming the model output through a 60-second function would be cut off.

## The design: job + background worker + polling
```
Browser ──POST /api/agent/chat──▶ agent-chat (sync, < 1 s)
                                   • auth + console password + rate limit + daily cap
                                   • create job {status: queued} in Netlify Blobs
                                   • POST /api/agent/run with HMAC(jobId) ──▶ 202
        ◀── 202 {jobId} ────────────
                                   agent-run-background (background, ≤ 15 min)
                                   • verify HMAC, load job, idempotency checks
                                   • Claude tool loop (stream per turn, finalMessage)
                                   • after every tool call: append a step, save job
                                   • save reply + proposal, status: done
Browser ──GET /api/agent/job?id── every 2.5 s ──▶ agent-job (sync) → status, steps, reply, diff
Browser ──POST /api/agent/approve──▶ agent-approve (sync, a few GitHub calls, < 10 s)
```

### Why these choices
- **Netlify Blobs with `consistency: "strong"`** holds job state: no extra database, readable immediately by the polling function (eventual consistency could show stale status for up to a minute).
- **Polling, not streaming:** background functions can't stream to the client; a 2.5 s poll is simple, works on phones and survives a tab switch. The UI shows the latest steps ("Reading src/app/…") so long jobs feel alive.
- **Idempotent worker:** Netlify retries failed background invocations. The worker skips jobs that are `done`/`error`, counts `attempts` (max 2), and only re-throws (to get a retry) when another attempt is allowed. Proposals are pure data until approval, so a retry can't double-commit.
- **Self-imposed budget inside the 15 minutes:** at most 24 model turns and a 12-minute soft deadline; then it returns what it has with a "ran out of time, ask for a smaller change" note. `max_tokens` 32 000 per turn with streaming (`stream().finalMessage()`) avoids HTTP timeouts on long outputs.
- **Model behavior settings:** adaptive thinking with `effort: "high"`; tool inputs streamed eagerly and **validated with Zod** (a truncated input becomes an `INVALID_JSON` tool error the model can retry); `stop_reason` handled (`refusal` → clear message; `max_tokens` → note); server-side fallbacks enabled.
- **Approval stays synchronous:** a commit is ~5 GitHub API calls. It re-reads file SHAs to detect conflicts, so it's safe even hours after the proposal.

## When a job is still too big
- Ask for smaller steps ("first the data function, then the page").
- Lower effort or use a faster agent (`sonnet`) for simple edits.
- Beyond 15 minutes per request: move the loop to a queue worker outside Netlify (e.g. a small container), or to Claude Managed Agents (Anthropic hosts the loop and sandbox), keeping the same propose → approve contract.

## Failure modes and what the user sees
| Situation | Result |
|---|---|
| Worker crashes once | Netlify retries; UI keeps polling |
| Worker fails twice | Job `error`, "The agent failed twice. Please try again." |
| 15-minute hard kill | `agent-job` marks a job silent for 20 minutes as `error` ("ran out of time"), so the UI stops spinning |
| Daily cap reached | 429 with a message |
| Rate limit hit | 429 from Netlify; UI says "slow down" |

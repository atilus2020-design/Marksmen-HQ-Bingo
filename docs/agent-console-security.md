# Agent Console: security research and design

**Goal:** let trusted admins chat with AI agents that can propose code changes to the live app's repository, without creating a path for an attacker (or a confused agent) to change code, read secrets or run up costs.

## Threat model
| Threat | Example | Main controls |
|---|---|---|
| Outsider reaches the console | Guesses the URL, brute-forces the password | Supabase login **and** admin/tech role **and** console password; rate limits; HttpOnly signed cookie |
| Insider misuse / stolen admin session | Member account hijacked | Role check from DB on every call; separate console password; human approval; audit trail in Git |
| Prompt injection | A file or chat message tells the agent to exfiltrate keys or edit CI | Agent has **no secrets** in context, **no network tools**, **read/propose only**; path allow-list enforced server-side twice; human reviews a diff |
| Agent writes somewhere dangerous | Edits `netlify.toml`, functions, CI, `.env`, dependencies, its own prompt | Deny-list beats allow-list; re-validated at approval; token scoped to one repo, Contents only |
| Secret leakage to the browser | API key in a client bundle or response | Keys only in Netlify Functions env; responses are filtered (`publicJob`); no `NEXT_PUBLIC_` secrets |
| Cost blow-up | Loops or spam | Per-IP rate limits, daily job cap, turn cap (24), time cap (12 min), Claude Console spend limit |
| CSRF | Another site posts to `/api/agent/approve` | `SameSite=Strict` cookie + Origin must equal host + custom `X-Agent-Console: 1` header |
| Stale overwrite | Agent's proposal based on an old file | Base blob SHA recorded per file; approve refuses if any changed |
| Replay / forged background call | Someone POSTs to `/api/agent/run` | HMAC signature over the job id with the session secret; job state machine ignores finished jobs |

## 1. Password gate (defense in depth)
- **Layer 1, app identity:** every function reads the Supabase session cookie with `@supabase/ssr`, calls `auth.getUser()` (server-verified) and loads `profiles.role`. Only active `admin` or `tech` pass. (`src/lib/agents/guard.ts`)
- **Layer 2, console password:** `AGENT_CONSOLE_PASSWORD` (≥ 12 chars or the console stays locked) compared in **constant time** (both sides SHA-256-hashed, then `timingSafeEqual`). A wrong password adds a 400 ms delay on top of the platform rate limit.
- **Session:** on success the function sets `mhq_agent=<expiry>.<nonce>.<HMAC-SHA256>` signed with `AGENT_CONSOLE_SESSION_SECRET`: `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800` (8 h). Stateless, tamper-evident, expires; rotate the secret to log everyone out. JavaScript can't read it.
- Why not only the Supabase role? A stolen admin session or a careless shared device should not be enough to change production code; the second factor is cheap and separately rotatable. Upgrade path: replace the shared password with per-user WebAuthn/passkeys or Netlify's password-protected deploys/SSO on paid plans.
- Tests: `tests/unit/agent-session.test.ts` (password, weak-password lockout, expiry, tampering, cookies, CSRF, internal HMAC). Verified locally: member → 403, admin/tech → unlock works, wrong password → 401.

## 2. Fine-grained GitHub token limited to this one repository
- Use a **fine-grained personal access token**, not a classic token: it can be restricted to **selected repositories** and to individual permissions, and it **must** have an expiry (GitHub allows up to one year; organizations can enforce shorter lifetimes and require approval).
- Grant only **Repository → Contents: Read and write** (needed for `GET /contents`, `GET /git/trees`, `POST /git/trees`, `POST /git/commits`, `PATCH /git/refs`). **Metadata: Read** is mandatory and automatic. Do **not** grant Workflows, Actions, Administration, Secrets, Pull requests or Issues.
- Not granting **Workflows** means even a bug in the allow-list could not change `.github/workflows/*` (GitHub refuses workflow-file changes without that permission).
- GitHub returns the `X-Accepted-GitHub-Permissions` header on 403s, useful to confirm the token has exactly what each call needs.
- Commit path: the Git Data API builds **one atomic commit** (tree → commit → fast-forward ref, `force: false`). It never force-pushes; if the branch moved, the ref update fails safely.
- Safer variant (recommended once the team grows): set `GITHUB_BRANCH=agent-proposals` and let a human merge a pull request into `main`, with **branch protection** on `main` (required reviews/checks). Then the console can never touch production directly.
- Alternative: a **GitHub App** installed on just this repo, with short-lived installation tokens. More setup, no expiring PAT to rotate.

Sources: GitHub Docs, "Managing your personal access tokens" and "Permissions required for fine-grained personal access tokens" (docs.github.com).

## 3. Allow-list of paths agents may change
`src/lib/agents/policy.ts`, checked when the agent proposes (it gets the errors back and can fix them), **again** in `agent-approve` before committing, and **again** inside `commitFiles`.

| Allowed (write) | Always denied (wins) |
|---|---|
| `src/app/**`, `src/components/**`, `src/lib/**` (`.ts/.tsx/.css`) | `.env*`, `*.pem/key/p12/pfx`, anything named secret/credential/private key |
| `docs/**/*.md`, `tests/{unit,e2e,db}/**/*.ts` | `netlify.toml`, `netlify/**` (the functions that hold keys) |
| `public/**` (svg, png, webmanifest, md, txt) | `.github/**`, `.claude/**` (agents can't rewrite their instructions), `scripts/**` |
| new `supabase/migrations/<14-digit>_<name>.sql` | `src/lib/agents/**`, `src/lib/supabase/**`, `src/middleware.ts` |
| `README.md` | `package.json`, lockfiles, `next.config.*`, `supabase/config*`, `supabase/seed*` |

Also enforced: path normalization (no `..`, absolute paths, empty segments, control characters), max 12 files per proposal, 200 KB per file, and a **secret scanner** that rejects content containing Anthropic/GitHub/Resend keys, private keys or JWT-shaped strings. Reads are allowed repo-wide except secrets and vendor folders. Tested in `tests/unit/agent-policy.test.ts`.

Note on migrations: approving a migration commits the file only; it is not applied to the database until an admin runs it (see [deployment-netlify.md](deployment-netlify.md)). Review SQL carefully: it can change RLS.

## 4. No secrets in the browser
- `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `AGENT_CONSOLE_PASSWORD`, `AGENT_CONSOLE_SESSION_SECRET` exist only as Netlify environment variables read by functions. None is prefixed `NEXT_PUBLIC_`, and nothing in `src/components` imports the server modules.
- The browser receives `publicAgents()` (no system prompts) and `publicJob()` (status, steps, reply, proposal diff; no attempts, no internal fields).
- Errors from GitHub are summarized; request headers (which contain the token) are never logged or echoed.
- The agent itself never sees a secret: secrets aren't in its prompt, and its only tools are read-repo/propose. The secret scanner is a backstop.
- Recommendation: in Netlify, scope these variables to **Functions** (not Builds/Runtime for other contexts) and mark them as secret values so they are masked in logs.

## 5. Rate limits and cost controls
Netlify **function rate limiting** is declared in each function's `config.rateLimit` (it cannot be set in `netlify.toml`; window ≤ 180 s; aggregate by IP and/or domain; action `rate_limit` returns 429):

| Endpoint | Limit |
|---|---|
| `/api/agent/login` | 10 / 60 s per IP |
| `/api/agent/chat` | 6 / 60 s per IP |
| `/api/agent/approve` | 5 / 60 s per IP |
| `/api/agent/job` (polling) | 120 / 60 s per IP |

Plus: `AGENT_DAILY_JOB_LIMIT` (global daily cap, default 60, counted in Blobs), max 40 chat turns × 20 000 characters per request, 24 tool-loop turns and 12 minutes per job, and a **spend limit in the Claude Console**. Supabase Auth has its own limits for the login itself.

Source: Netlify Docs, "Rate limiting" (docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/) and Functions API `config.rateLimit`.

## 6. Human approval and audit
- The only code path that writes to GitHub is `agent-approve`, reachable only after the checks above and a browser `confirm()`.
- The commit message records the agent and the approving profile id; Git history is the audit log. Netlify keeps every deploy, so **rollback = "Publish deploy" on the previous one** in Netlify, or `git revert`.

## Residual risks
- An approved change can still be wrong: review diffs like a pull request, prefer the `agent-proposals` branch + PR flow, and keep CI/tests required on `main`.
- Shared console password: rotate it when someone leaves the team (and rotate the session secret to end sessions).
- Netlify Blobs job records contain chat text and proposed code; don't paste personal data into chats.

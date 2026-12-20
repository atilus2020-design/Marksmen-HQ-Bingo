# Architecture

## Stack
| Layer | Choice | Why |
|---|---|---|
| Web app | **Next.js 15 (App Router) + TypeScript + Tailwind CSS 3** | Server components and server actions keep data access on the server; one codebase |
| Hosting | **Netlify** (Next.js runtime auto-detected) + **Netlify Functions** | Requested by the ministry. Functions run the Agent Console and scheduled email |
| Database / auth / files | **Supabase**: Postgres, Auth, Row Level Security, private Storage, pg_cron | Security enforced in the database, not only in the UI |
| Validation | **Zod** in every server action and function | Never trust the browser |
| Exports | **exceljs** (Excel) and a print stylesheet (PDF via the browser's "Save as PDF") | No server-side PDF engine to maintain |
| Email | **Resend** via a scheduled Netlify Function | Optional; in-app notifications work without it |
| AI agents | **Claude API** (`@anthropic-ai/sdk`) from Netlify Functions only | Key never reaches the browser |
| Tests | **Vitest** (unit + DB permissions), **Playwright** + **axe-core** (e2e + accessibility) | |

Cost target: free tiers to start; about $25 (Supabase Pro, for PITR backups) plus Netlify's free/Personal plan and Claude API usage.

## Folders
```
src/
  app/
    (app)/            signed-in pages: Home, boards, assignments, command-center, my-group,
                      reports (+print), events, calendar, finances, leaderboard, members(/[id]),
                      resources, notifications, admin, agents
    actions/          server actions (auth, goals, ministry, admin): Zod + role re-check
    api/export/       Excel export + goal-import template (run as the signed-in user, RLS applies)
    login (access-code screen), offline
  components/         BingoBoard, GoalPanel, AgentConsole, Nav, ui primitives …
  lib/
    bingo/            PURE calculation module (types.ts, calc.ts): status, pace, lines, health, points
    agents/           Agent Console: policy (allow-list), session (password gate), github, runner, jobs
    supabase/         server/browser clients
    data.ts           data loading (cached per request), viewer + role helpers
    import.ts         pure Excel-row parser for goal import
    reporting.ts      monthly/quarterly/annual tables
  middleware.ts       refreshes the Supabase session; redirects signed-out users to /login
netlify/functions/    agent-login, agent-chat, agent-run-background, agent-job, agent-approve,
                      send-notification-emails (scheduled), weekly-reminders (scheduled, optional)
supabase/migrations/  schema, RLS, workflow RPCs, audit/storage/admin. ALL schema changes go here
supabase/seed.sql     six groups, 2027 boards (132 goals), badges, 13 clearly marked sample users
scripts/build-agents.mjs  .claude/agents/*.md → src/generated/agents.json (runs before build)
tests/unit, tests/db, tests/e2e
docs/                 you are here
```

## Request flow
1. **Middleware** refreshes the Supabase auth cookie. Signed-out visitors go to `/login`, the access-code screen (see [security.md](security.md#authentication)).
2. **Server components** load data with the *user's* Supabase session, so **RLS decides what each person sees**. `src/lib/data.ts#loadMinistry` loads every board of a year once per request and derives status, lines, health and points with the pure functions in `src/lib/bingo/calc.ts`.
3. **Mutations** are server actions in `src/app/actions/*`. Each one: parses input with Zod → loads the viewer from the database → re-checks the role → writes through RLS → `revalidatePath` → redirects back with a flash message. Workflow transitions (submit, approve/return, reopen, assign, event review) are Postgres **RPCs** (`security definer`) that re-check permissions in SQL.
4. **Triggers** write the audit log, create notifications, guard protected columns, and keep counters in sync.
5. **Derived values are never stored.** Square status, pace, bingo lines, health, points and participation are computed on read from raw facts (approved status, logs, milestones, counter entries). See [bingo-rules.md](bingo-rules.md).

## Agent Console flow (summary)
Browser → `/api/agent/chat` (sync function: auth + password gate + rate limit, creates a job in Netlify Blobs) → `/api/agent/run` (background function, ≤15 min, Claude tool loop that can only *read* the repo and *propose* changes) → browser polls `/api/agent/job` → human clicks **Approve** → `/api/agent/approve` re-validates and commits to GitHub → Netlify redeploys. Details: [agent-console.md](agent-console.md).

## Time
"Today" uses `APP_TIMEZONE` (default America/New_York). Each year has an optional **as-of override** date for demos and tests; the seed sets 2027-05-15 so the sample data shows realistic mid-year progress. Clear it in Admin → Years before real use.

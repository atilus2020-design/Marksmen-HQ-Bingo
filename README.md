# Marksmen HQ

**Where brotherhood meets accountability.** The installable web app (PWA) of the Marksmen Ministry at The Ark Church of God: 2027 ministry goals as interactive 5×5 bingo boards, with evidence, approvals, weekly reports, events, finances, a leadership Command Center and an in-app **Agent Console**.

Next.js 15 · TypeScript · Tailwind · Supabase (Postgres, Auth, RLS, Storage) · Netlify (Functions, Blobs) · Claude API · Vitest · Playwright.

📚 **Full documentation: [`docs/`](docs/README.md)** · 🧭 [Admin guide](docs/admin-guide.md) · 🧭 [Leader guide](docs/leader-guide.md)

## Local setup
Requirements: Node 22, Docker (for the local Supabase stack).
```bash
npm install
npx supabase start            # local Postgres/Auth/Storage; prints URL and keys
cp .env.example .env.local    # paste the local URL, anon key and service_role key
npm run db:reset              # applies supabase/migrations + supabase/seed.sql
npm run dev                   # http://localhost:3000
```
The app opens to an **access-code screen**: the code sets the role and group, then you type your name. The seed creates random codes; list them with `docker exec supabase_db_Marksmen-HQ-Bingo psql -U postgres -c "select label, code from access_codes order by label"`. To act as a **sample user**, enter the code for their role plus their exact sample name, e.g. the *Media Member* code with `Sample Media Member` (13 sample people, all named `Sample …`). Remove them all in **Admin → Sample data**.

The seed sets an **as-of date of 2027-05-15** so the boards show mid-year progress. Clear it in Admin → Years & thresholds for real use.

## Environment variables
See [`.env.example`](.env.example). Public: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`. **Server-only secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `AGENT_CONSOLE_PASSWORD`, `AGENT_CONSOLE_SESSION_SECRET`. Never prefix a secret with `NEXT_PUBLIC_`.

## Database
- All schema lives in `supabase/migrations/` (schema → RLS → workflow RPCs → audit/storage/admin). Add new timestamped files; never edit applied ones.
- `supabase/seed.sql`: the six groups (GovernMen + five groups) with their categories, the 2027 year, six boards × 22 goals, badges, and clearly marked sample users and activity.
- Apply to a hosted project: `npx supabase link --project-ref <ref> && npx supabase db push`.

## Tests
```bash
npm run typecheck && npm run lint
npm run test:unit                       # 63 calculation, import and Agent Console tests
npm run test:db                         # 20 direct-API permission tests (needs local Supabase + env, see docs/testing.md)
npm run build && npm start              # then, in another terminal:
npm run test:e2e                        # 14 Playwright acceptance + axe accessibility tests at 390×844
```

## Deploy (Netlify)
Import the repo in Netlify (build `npm run build`, publish `.next`; `netlify.toml` is included), set the environment variables, deploy. Step-by-step with Supabase auth settings, scheduled jobs and costs: [docs/deployment-netlify.md](docs/deployment-netlify.md). Agent Console setup (API key, fine-grained GitHub token, password): [docs/agent-console.md](docs/agent-console.md).

## Backup and restore
Supabase daily backups (Pro) or Point-in-Time Recovery, plus a monthly `supabase db dump` and storage download kept off-repo. Restore steps for small mistakes (audit log), whole-database restore, new-project restore and code rollback: [docs/backup-and-restore.md](docs/backup-and-restore.md).

## Add a group / create a new year (no developer needed)
- **Group:** Admin → Groups & boards → *Add a group* (name, short name, color, 5 categories) → Admin → Import goals (download the template, fill 22 rows, upload) → Admin → Users to add members and a leader.
- **Year:** Admin → Years & thresholds → *Create next year's boards* (copies all boards, goals and checklists from a template year with deadlines moved, progress reset) → *Make current*. Previous years remain viewable on every page with a year picker.

> "Iron sharpeneth iron; so a man sharpeneth the countenance of his friend." Proverbs 27:17

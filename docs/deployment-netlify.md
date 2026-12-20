# Deployment on Netlify (with Supabase)

Nothing has been deployed yet. These are the exact steps. Expect about an hour the first time.

## 1. Supabase project
1. Create a project at supabase.com (region near the church, e.g. East US). Free tier is fine to start; **Pro ($25/mo)** adds daily backups for 7 days and optional Point-in-Time Recovery (see [backup-and-restore.md](backup-and-restore.md)).
2. Apply the schema from your computer:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-ref>
   npx supabase db push            # applies supabase/migrations/*
   ```
3. Seed: for a demo, run `supabase/seed.sql` in the SQL editor (it creates the six boards **and 13 sample users**). For production you can run it too and then use **Admin → Sample data → Clear** once real users exist, or copy only the groups/years/boards/goals part.
4. Authentication settings:
   - Sign In / Providers → Email: **disable "Allow new users to sign up"**. People enter with access codes; the server creates their hidden login.
   - URL configuration: Site URL = your Netlify URL. (No redirect URLs are needed: there are no email links.)
5. Database → Extensions: enable **pg_cron** (the migration schedules weekly reminders when it's available). If you can't, set `REMINDERS_VIA_NETLIFY=true` on Netlify instead.
6. Get the access codes: the seed creates them at random. Read them in the SQL editor with
   `select label, code from public.access_codes order by label;` (or, once signed in, Admin → Access codes & people). If you did not run the seed, run `select public.ensure_access_codes();` first. Enter the **Admin** code and your name to become the first real admin. **`SUPABASE_SERVICE_ROLE_KEY` must be set on Netlify**, or nobody can sign in.

## 2. Netlify site
1. Netlify → Add new project → Import from GitHub → this repository. Build command `npm run build`, publish `.next` (from `netlify.toml`). The Next.js runtime is detected automatically; functions in `netlify/functions/` are picked up from `netlify.toml`.
2. Environment variables (Site configuration → Environment variables):

| Variable | Value | Scope |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | all |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key | all |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key (**secret**) | Functions + runtime |
| `NEXT_PUBLIC_SITE_URL` | `https://<your-site>` | all |
| `APP_TIMEZONE` | `America/New_York` | all |
| `RESEND_API_KEY`, `EMAIL_FROM` | for email notifications (optional) | Functions |
| `REMINDERS_VIA_NETLIFY` | `true` only without pg_cron | Functions |
| Agent Console vars | see [agent-console.md](agent-console.md) | Functions |

3. Deploy. Visit the site, enter a code and your name, check Home, Boards and Command Center.
4. Clear the demo **as-of date** in Admin → Years & thresholds (the seed sets 2027-05-15).
5. Optional: custom domain (e.g. `hq.<church-domain>`); HTTPS is automatic.

## 3. Scheduled jobs
| Job | Where | When |
|---|---|---|
| Email digests of unread notifications | `netlify/functions/send-notification-emails.mts` | every 15 min (skips without `RESEND_API_KEY`; never emails sample users) |
| Weekly report-due + behind-schedule reminders | pg_cron `marksmen-weekly-reminders` (fallback `weekly-reminders.mts`) | Mondays 13:00 UTC |

## 4. Every later change
- Code: push to `main` (or approve in the Agent Console) → Netlify builds and deploys. Every deploy is kept; roll back with **Deploys → (older deploy) → Publish deploy**.
- Schema: add a migration file, test locally with `npm run db:reset` and `npm run test:db`, then `npx supabase db push`. **Apply migrations before deploying code that needs them.** Agent-proposed migrations are committed but never applied automatically.

## 5. New year / new group (no developer needed)
- **New year:** Admin → Years & thresholds → *Create next year's boards* (copies every board, goal and checklist from a template year, moves deadlines, resets progress). Then *Make current*. Old years stay viewable everywhere via the year picker.
- **New group:** Admin → Groups & boards → *Add a group* with 5 categories → import its 22 goals (Admin → Import goals) → add members (Admin → Users).

## Costs (estimate)
| Item | Monthly |
|---|---|
| Netlify | $0 on the free plan for this traffic (credit-based plans include functions, background functions and Blobs). Upgrade if function usage grows |
| Supabase | $0 (free) → **$25 Pro** recommended for backups; PITR add-on extra |
| Resend | $0 up to 3,000 emails/month |
| Claude API | pay per use; set a monthly limit in the Claude Console (typical light use: a few dollars to $20) |

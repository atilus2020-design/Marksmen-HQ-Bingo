# Application security and privacy

The Agent Console has its own files: [agent-console-security.md](agent-console-security.md).

## Principles
1. **Enforce in the database.** RLS on every table and bucket (see [data-model-and-rls.md](data-model-and-rls.md)). The UI hides buttons for convenience only.
2. **Re-check on the server.** Every server action parses input with Zod, loads the viewer's role from `profiles`, and re-checks it. Client-supplied role values are never used.
3. **Minimal personal data.** Name, email, optional photo, skills, bio. **Sensitive goals** (evangelism, financial education) show a privacy banner and are meant for **counts and anonymous feedback only**: no names, no photos of people being served, no personal financial details.
4. **The technical admin maintains accounts but cannot see finances, evidence files or individual participation**: hidden in the UI (no Finances nav, admin page limited to Users) *and* denied by RLS (`is_member_of` is never true for tech; finance/evidence/participation policies exclude tech).

## Authentication
- Supabase Auth: email + password, magic link (no account creation from the login page; no user enumeration), password reset (min. 10 characters).
- `@supabase/ssr` cookies, refreshed in middleware; signed-out users are redirected to `/login`.
- **Rate limits:** Supabase Auth has built-in per-IP limits for sign-in, OTP/magic-link and recovery emails. Review them in Supabase → Authentication → Rate Limits and turn on CAPTCHA (hCaptcha/Turnstile) if abuse appears. The Agent Console functions use Netlify's function rate limiting.
- New accounts are created by **invitation** (Admin → Users). Self-signup should be **disabled** in Supabase → Authentication → Providers → Email.

## Admin routes
`/admin` and `/agents` require admin (or tech, limited) in the page *and* every admin action calls `adminCtx`, which re-checks the role. RPCs re-check in SQL.

## Uploads
- Type allow-list and size limits in the server action **and** in the bucket configuration.
- Images re-encoded with `sharp` to strip EXIF (including GPS location).
- Stored under random UUID names in private buckets; downloads use short-lived signed URLs.

## Headers
`next.config.mjs` sets `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`. `poweredByHeader` is off. Suggested next step: a Content-Security-Policy with nonces once the inline theme script is moved to a nonce.

## Secrets
| Secret | Where | Browser? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Netlify env | yes, by design; RLS protects data |
| `SUPABASE_SERVICE_ROLE_KEY` | Netlify env | **never**; used only for invites and scheduled jobs, after a role check |
| `RESEND_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `AGENT_CONSOLE_*` | Netlify env | **never** |

`.env*` files are git-ignored. `src/lib/supabase/server.ts` imports `server-only`, so a client import fails the build.

## Audit and retention
- Postgres triggers write `audit_log` (who, table, row, action, before, after, when) for goals, reviews, logs, milestones, counters, evidence, comments, reports, events, finances, profiles, memberships, groups, boards and years. Viewer: Admin → Audit log.
- `years.retention_years` (default 7) records the retention policy per year. Purging old years is a manual, documented step (see [backup-and-restore.md](backup-and-restore.md)), never automatic.

## Exports
Excel export and the print/PDF page run **as the signed-in user**, so RLS limits the contents: a leader's export contains only what he may see.

## Known gaps / next steps
- CSP header (see above).
- CAPTCHA on login if needed.
- Optional: virus scanning of uploads (e.g. a Supabase Edge Function with ClamAV) if files are shared widely.

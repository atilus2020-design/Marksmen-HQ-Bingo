# Application security and privacy

The Agent Console has its own files: [agent-console-security.md](agent-console-security.md).

## Principles
1. **Enforce in the database.** RLS on every table and bucket (see [data-model-and-rls.md](data-model-and-rls.md)). The UI hides buttons for convenience only.
2. **Re-check on the server.** Every server action parses input with Zod, loads the viewer's role from `profiles`, and re-checks it. Client-supplied role values are never used.
3. **Minimal personal data.** The name a person types, optional photo, skills, bio. No email addresses or passwords. **Sensitive goals** (evangelism, financial education) show a privacy banner and are meant for **counts and anonymous feedback only**: no names, no photos of people being served, no personal financial details.
4. **The technical admin maintains accounts but cannot see finances, evidence files or individual participation**: hidden in the UI (no Finances nav, admin page limited to Users) *and* denied by RLS (`is_member_of` is never true for tech; finance/evidence/participation policies exclude tech).

## Authentication
**Access codes, no accounts.** The site opens to a code screen. Each code grants one role, and for leaders and members one group: one **Admin** code, one **Technical Admin** code, and a **Leader** and a **Member** code per group (the leadership group uses the Admin code). After the code the person types their name.
- **How it works:** the server action `enterWithCode` (`src/app/actions/auth.ts`) calls `redeem_access_code` (checks the code, rate-limits) and `code_identity` (finds or creates the profile for that name under that code, with the code's role and group membership). Both are `SECURITY DEFINER` and executable **only by the service role**. Each person is still a Supabase auth user with a hidden address (`person-…@code.marksmen.local`); the server sets a random one-time password and signs in with it, so the browser gets an ordinary `@supabase/ssr` session cookie and **every RLS rule applies unchanged**. Nobody ever sees an email or password.
- **Codes:** 8 characters from a 32-letter alphabet without look-alikes (about 10¹² combinations), or a custom 6–20 letters/digits. Case, spaces and dashes are ignored. Stored in `access_codes`, readable only by admins (all codes) and the technical admin (every code except the Admin code). They change only through `set_access_code` / `set_access_code_active` / `ensure_access_codes`; the technical admin cannot change the Admin code.
- **Rate limits:** `redeem_access_code` refuses after **10 wrong codes per device address in 15 minutes** and **300 wrong codes ministry-wide in 15 minutes**. Only a SHA-256 hash of the address is stored, and attempts are deleted after a day.
- **Revoking access:** changing or turning off a code deletes the Supabase sessions of everyone who used it (`end_code_sessions`) and `my_code_ok()` makes the app refuse any session older than the last change. To block one person without changing the code, untick **Active** for them (Admin → Access codes & people).
- **Known trade-off:** a code is shared, so anyone who has a group's code can type any name. Credit and the audit trail record the *name typed*; they are trustworthy only as far as the code is kept within the group. Change a code when someone leaves or it is shared too widely.
- Self-signup stays **disabled** in Supabase → Authentication → Sign In / Providers. Admin-side account creation is not needed and the email invite flow was removed.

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
| `SUPABASE_SERVICE_ROLE_KEY` | Netlify env | **never**; used only for access-code sign-in and scheduled jobs |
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

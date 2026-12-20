# Backup and restore

## What is backed up
| Data | Backup | Who restores |
|---|---|---|
| Database (all tables) | Supabase **daily backups** (Pro: 7 days kept). Optional **Point-in-Time Recovery** add-on: restore to any second within the window | Technical admin in Supabase dashboard |
| Storage files (evidence, receipts, event docs) | **Not** included in database backups. Use the monthly export below | Technical admin |
| Code | GitHub (every commit) + Netlify (every deploy) | Anyone with repo access |
| Settings (env vars) | Keep a copy in the church's password manager | Technical admin |

## Monthly routine (10 minutes, technical admin)
1. Download a logical dump: `npx supabase db dump --linked -f backups/marksmen-$(date +%Y-%m).sql` and `npx supabase db dump --linked --data-only -f backups/marksmen-data-$(date +%Y-%m).sql`. Store it in the church's private drive (it contains personal data, never in the Git repo).
2. Download the storage buckets `evidence`, `receipts` and `event-docs` (Supabase dashboard → Storage, or the Supabase CLI's `storage cp` command; check `npx supabase storage --help` for the current syntax).
3. Leadership: Reports → **Export Excel** for the current year (a human-readable archive).

## Restore procedures
**A. Someone deleted or changed something (small mistake).** Look in Admin → **Audit log**: every change has the before/after values. Re-enter the old values by hand, or have the technical admin run an `update … set … = (before->>'field')` from the audit row.

**B. Bad migration or bulk mistake (whole database).**
1. Pause writes: tell leaders, or set the Netlify site to a maintenance deploy.
2. Supabase → Database → Backups → choose a daily backup (or a PITR timestamp just before the mistake) → **Restore**. This replaces the whole database; changes after that time are lost.
3. Re-apply any migrations created after the backup point (`npx supabase db push`).
4. Check Home, Boards and Command Center; announce the restore point to users.

**C. Restore into a new project (disaster / testing a backup).** Create a new Supabase project → `psql "<new-connection-string>" -f marksmen-YYYY-MM.sql` (schema) and the data file → re-upload storage folders → point Netlify env vars at the new project → redeploy.

**D. Code broke after a deploy.** Netlify → Deploys → pick the last good deploy → **Publish deploy** (instant). Then fix forward or `git revert` the bad commit.

Test restore C once a year with the latest dump. A backup that has never been restored is a hope, not a backup.

## Retention
Each year has a `retention_years` setting (default 7) as the ministry's stated policy. Purging is manual and deliberate: after the retention period, leadership decides, exports the year to Excel, and the technical admin deletes that year's boards (cascades to goals and activity) in the SQL editor.

## Sample data
Admin → Sample data → type CLEAR removes all `@sample.marksmen.test` users and their activity in one action (database function `clear_sample_data`). Take a backup first.

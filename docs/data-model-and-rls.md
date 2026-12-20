# Data model and row-level security

Source of truth: `supabase/migrations/` (4 files, applied in order). Seed: `supabase/seed.sql`. Never edit an applied migration; add a new timestamped file.

## Tables (all have `id uuid`, `created_at`, `updated_at` unless noted)
| Area | Tables |
|---|---|
| People | `profiles` (user_id → auth.users, full_name, email, avatar_url, skills[], bio, role `admin/leader/member/tech`, active, is_sample), `group_memberships` (profile, group, is_leader) |
| Structure | `groups` (name, short_name, purpose, color, sort_order, is_leadership, active), `years` (year, as_of_override, weekly/monthly targets, on_track/attention %, points_per_goal/bingo/log, is_current, retention_years), `boards` (year, group, categories[5], timelines, free_cells) |
| Goals | `goals` (board, row, col, category, timeline, title, description, why_it_matters, kind, target, unit, deadline, completion_requirements, evidence_types[], requires_approval, sensitive, assignee_type/profile, status, counter_value, submitted/approved by/at), `goal_milestones`, `goal_period_logs` (unique goal+period), `goal_counter_entries`, `goal_volunteers`, `goal_reviews`, `goal_change_proposals`, `evidence`, `comments` |
| Reporting | `weekly_reports` (unique group+year+week) |
| Events | `events`, `event_help_requests`, `event_reviews`, `event_outcomes`, `event_documents` |
| Money | `finance_entries` (income/expense, numeric(10,2), receipt_path, status pending/approved/rejected) |
| Recognition | `badges`, `badge_awards`, `announcements`, `notifications` (+ emailed_at) |
| History | `audit_log` (bigint id; actor, table, row, action, before, after, at), filled by triggers |

Groups, members, boards and years are **data**: add a group or a year in Admin Settings without a developer.

## Security model
- **RLS is enabled on every table**; `anon` has no access. Authorization lives in `SECURITY DEFINER` helper functions with `search_path = ''`: `current_profile_id()`, `current_app_role()`, `is_admin()`, `is_tech()`, `is_member_of(group)` (never true for tech), `is_leader_of(group)`, `goal_group_id(goal)`, `can_view_group`, `can_contribute`, `can_lead`.
- Roles are read from `profiles.role` in the database, never from JWT claims or the client. A trigger (`guard_profile_update`) stops anyone but an admin changing `role`, `active` or `is_sample`; an admin cannot remove his own admin role; the tech admin cannot grant or revoke admin.
- **Workflow RPCs** (`submit_goal`, `review_goal`, `reopen_goal`, `assign_goal`, `decide_change_proposal`, `review_event`) re-check permissions and state in SQL and write review rows; tables like `goal_reviews` have no direct insert grant.
- **Guard triggers**: goals are locked while submitted/approved; period logs reject future periods and periods outside 1–52/1–12; milestone updates stamp who/when; finance entries by admins are auto-approved, others forced to `pending`; event status changes are restricted by role.

## Who can read/write what (summary)
| Data | Read | Write |
|---|---|---|
| Groups, boards, goals, milestones (titles/status) | everyone signed in (incl. tech) | admin; contributors tick milestones of their group |
| Period logs, counter entries, comments, evidence rows | own group members/leaders + admin | own group (not tech); deletes by author/leader/admin |
| Weekly reports | own group + admin | leader of the group (or admin) |
| Events | approved/completed: everyone; others: own group, helping groups, admin | leaders propose, members suggest, admin reviews |
| Finances | own group + admin (**never tech**) | leaders (pending) / admin (approved) |
| Individual participation (`participation_activity` RPC) | admin: all; leader: own groups; member: self; **tech: none** | n/a (derived) |
| Aggregates (`board_progress`, `ministry_aggregates`) | everyone, anonymous counts only | n/a |
| Audit log | admin only | triggers only |
| Notifications | recipient only | system (RPCs/triggers) |

## Storage
Private buckets, signed URLs (1 hour), path-based policies on the first folder:
- `evidence/{goal_id}/…` (25 MB; images, video, PDF, Office, text), readable by the goal's group + admin.
- `receipts/{group_id}/…` (10 MB; images, PDF), group + admin, never tech.
- `event-docs/{event_id}/…` (10 MB).
Images are re-encoded server-side with `sharp` (JPEG, rotation applied, **EXIF/GPS stripped**) before upload.

## Admin functions
- `create_year_from_template(from, to)`: copies boards, goals and milestones, shifts deadlines, resets progress.
- `clear_sample_data()`: removes the `@sample.marksmen.test` users and everything they logged; refuses if the caller is a sample user.
- `access_codes` (label, role, group_id, code, active, rotated_at) + `profiles.access_code_id`: sign-in by code. `ensure_access_codes()`, `set_access_code(id, code?)`, `set_access_code_active(id, bool)` for admins/tech (tech never the Admin code); `redeem_access_code(code, ip_hash)` and `code_identity(code_id, name)` for the **service role only**; `my_code_ok()` for the app's session check. `code_attempts` holds hashed addresses for rate limiting. Tests: `tests/db/access-codes.test.ts`.
- `queue_weekly_reminders()`: "report due" + "behind schedule" notifications. Scheduled with pg_cron Mondays 13:00 UTC (fallback: Netlify scheduled function).

## Proven by tests
`tests/db/permissions.test.ts` (20 tests) signs in as sample users through the public API and proves, among others: a Media member/leader cannot change Food goals, logs, evidence, reports or finances; members cannot approve; leaders' finance entries land as pending; tech cannot read finances, evidence or participation; nobody can forge `goal_reviews` or audit rows.

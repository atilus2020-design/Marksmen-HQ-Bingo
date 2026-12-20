-- Marksmen HQ: core schema
-- Groups, members, boards, years and goals are all DATA, not code.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ enums
create type public.app_role as enum ('admin', 'leader', 'member', 'tech');
create type public.timeline as enum ('annual', 'midyear', 'q1', 'weekly', 'monthly');
create type public.goal_kind as enum ('checklist', 'counter', 'weekly', 'monthly');
create type public.goal_status as enum ('active', 'submitted', 'approved', 'returned');
create type public.assignee_type as enum ('team', 'member');
create type public.review_decision as enum ('approved', 'returned');
create type public.proposal_status as enum ('pending', 'accepted', 'declined');
create type public.event_status as enum ('suggested', 'proposed', 'returned', 'approved', 'rejected', 'completed');
create type public.finance_type as enum ('income', 'expense');
create type public.finance_status as enum ('pending', 'approved', 'rejected');

-- ------------------------------------------------------------------ helpers
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ------------------------------------------------------------------ people
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text,
  avatar_url text,
  skills text[] not null default '{}',
  bio text,
  role public.app_role not null default 'member',
  active boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint full_name_len check (char_length(full_name) <= 120),
  constraint bio_len check (bio is null or char_length(bio) <= 2000)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  short_name text not null,
  purpose text,
  color text not null default '#167DB0',
  sort_order int not null default 0,
  is_leadership boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.group_memberships (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  is_leader boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, group_id)
);
create index on public.group_memberships (group_id);

-- ------------------------------------------------------------------ years & boards
create table public.years (
  id uuid primary key default gen_random_uuid(),
  year int not null unique check (year between 2000 and 2100),
  as_of_override date,
  weekly_target int not null default 48 check (weekly_target between 1 and 52),
  monthly_target int not null default 10 check (monthly_target between 1 and 12),
  on_track_pct int not null default 70 check (on_track_pct between 0 and 100),
  attention_pct int not null default 40 check (attention_pct between 0 and 100),
  points_per_goal int not null default 10,
  points_per_bingo int not null default 25,
  points_per_log int not null default 1,
  is_current boolean not null default false,
  retention_years int not null default 7,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index years_one_current on public.years (is_current) where is_current;

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  year_id uuid not null references public.years (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  categories text[] not null check (array_length(categories, 1) = 5),
  timelines jsonb not null default '["annual","midyear","q1","weekly","monthly"]'::jsonb,
  free_cells jsonb not null default '[[3,5],[5,3],[5,5]]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (year_id, group_id)
);

-- ------------------------------------------------------------------ goals
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  "row" int not null check ("row" between 1 and 5),
  col int not null check (col between 1 and 5),
  category text not null,
  timeline public.timeline not null,
  title text not null check (char_length(title) between 1 and 200),
  description text,
  why_it_matters text,
  kind public.goal_kind not null default 'checklist',
  target numeric,
  unit text,
  deadline date,
  completion_requirements text,
  evidence_types text[] not null default '{}',
  requires_approval boolean not null default true,
  sensitive boolean not null default false,
  assignee_type public.assignee_type not null default 'team',
  assignee_profile_id uuid references public.profiles (id) on delete set null,
  status public.goal_status not null default 'active',
  counter_value numeric not null default 0,
  submitted_at timestamptz,
  submitted_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (board_id, "row", col),
  constraint recurring_has_no_deadline check (kind not in ('weekly', 'monthly') or deadline is null),
  constraint counter_has_target check (kind <> 'counter' or (target is not null and target > 0))
);
create index on public.goals (board_id);
create index on public.goals (assignee_profile_id);

create table public.goal_milestones (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 200),
  position int not null default 0,
  done boolean not null default false,
  done_by uuid references public.profiles (id) on delete set null,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.goal_milestones (goal_id);

create table public.goal_period_logs (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  period int not null check (period between 1 and 52),
  logged_by uuid references public.profiles (id) on delete set null,
  logged_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 1000),
  attendance int check (attendance is null or attendance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (goal_id, period)
);

create table public.goal_counter_entries (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  amount numeric not null check (amount <> 0),
  note text check (note is null or char_length(note) <= 1000),
  "by" uuid references public.profiles (id) on delete set null,
  "at" timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.goal_counter_entries (goal_id);

create table public.goal_volunteers (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (goal_id, profile_id)
);

create table public.goal_reviews (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  reviewer_id uuid references public.profiles (id) on delete set null,
  decision public.review_decision not null,
  note text,
  "at" timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.goal_reviews (goal_id);

create table public.goal_change_proposals (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  proposed_by uuid references public.profiles (id) on delete set null,
  changes jsonb not null,
  reason text,
  status public.proposal_status not null default 'pending',
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime text not null,
  size_bytes bigint,
  kind text not null default 'document', -- photo | video | document | link
  note text,
  uploaded_by uuid references public.profiles (id) on delete set null,
  "at" timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.evidence (goal_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  "at" timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.comments (goal_id);

-- ------------------------------------------------------------------ reports
create table public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  year_id uuid not null references public.years (id) on delete cascade,
  week int not null check (week between 1 and 53),
  submitted_by uuid references public.profiles (id) on delete set null,
  attendance int check (attendance is null or attendance >= 0),
  wins text,
  needs_help text,
  "at" timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, year_id, week)
);

-- ------------------------------------------------------------------ events
create table public.events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  year_id uuid references public.years (id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  description text,
  purpose text,
  "date" date,
  "time" text,
  audience text,
  est_attendance int,
  budget numeric(10, 2),
  funding_plan text,
  volunteers_needed int,
  materials text,
  marketing_needs text,
  status public.event_status not null default 'proposed',
  proposed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.events (group_id);

create table public.event_help_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  what text,
  accepted boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, group_id)
);

create table public.event_reviews (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  reviewer_id uuid references public.profiles (id) on delete set null,
  decision public.event_status not null check (decision in ('approved', 'rejected', 'returned', 'completed')),
  note text,
  "at" timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.event_outcomes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references public.events (id) on delete cascade,
  attendance int,
  amount_spent numeric(10, 2),
  amount_raised numeric(10, 2),
  notes text,
  submitted_by uuid references public.profiles (id) on delete set null,
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.event_documents (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ finance
create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  year_id uuid references public.years (id) on delete set null,
  type public.finance_type not null,
  amount numeric(10, 2) not null check (amount > 0),
  description text not null,
  "date" date not null default current_date,
  receipt_path text,
  status public.finance_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.finance_entries (group_id);

-- ------------------------------------------------------------------ recognition & comms
create table public.badges (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  icon text,
  scope text not null check (scope in ('group', 'individual')),
  manual boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.badge_awards (
  id uuid primary key default gen_random_uuid(),
  badge_id uuid not null references public.badges (id) on delete cascade,
  year_id uuid references public.years (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete cascade,
  note text,
  awarded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (group_id is not null or profile_id is not null)
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  pinned boolean not null default false,
  author_id uuid references public.profiles (id) on delete set null,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  link text,
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.notifications (recipient_id, read_at);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  table_name text not null,
  row_id uuid,
  action text not null,
  before jsonb,
  after jsonb,
  "at" timestamptz not null default now()
);
create index on public.audit_log (table_name, "at" desc);

-- ------------------------------------------------------------------ updated_at triggers
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','groups','group_memberships','years','boards','goals','goal_milestones','goal_period_logs',
    'goal_counter_entries','goal_volunteers','goal_reviews','goal_change_proposals','evidence','comments',
    'weekly_reports','events','event_help_requests','event_reviews','event_outcomes','event_documents',
    'finance_entries','badges','badge_awards','announcements','notifications'
  ] loop
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

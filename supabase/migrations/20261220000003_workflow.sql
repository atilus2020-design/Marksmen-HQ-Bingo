-- Marksmen HQ: goal workflow (submit → approve/return → reopen), progress integrity,
-- notifications and aggregate read functions.

-- ------------------------------------------------------------------ notifications
create or replace function public.notify(recipient uuid, kind text, title text, link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (recipient_id, kind, title, link)
  select recipient, kind, title, link where recipient is not null
$$;
revoke execute on function public.notify(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.notify_admins(kind text, title text, link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (recipient_id, kind, title, link)
  select p.id, kind, title, link from public.profiles p where p.role = 'admin' and p.active
$$;
revoke execute on function public.notify_admins(text, text, text) from public, anon, authenticated;

create or replace function public.notify_group_leaders(gid uuid, kind text, title text, link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (recipient_id, kind, title, link)
  select m.profile_id, kind, title, link from public.group_memberships m
  join public.profiles p on p.id = m.profile_id
  where m.group_id = gid and m.is_leader and p.active
$$;
revoke execute on function public.notify_group_leaders(uuid, text, text, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ progress integrity
create or replace function public.goal_is_locked(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select g.status in ('submitted', 'approved') from public.goals g where g.id = gid), false)
$$;

-- Period logs: only on recurring goals, within range, not while submitted/approved.
create or replace function public.validate_period_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k public.goal_kind;
begin
  select kind into k from public.goals where id = coalesce(new.goal_id, old.goal_id);
  if tg_op = 'INSERT' then
    if k not in ('weekly', 'monthly') then
      raise exception 'Period logs are only for weekly or monthly goals' using errcode = '22023';
    end if;
    if (k = 'monthly' and new.period > 12) or new.period < 1 or new.period > 52 then
      raise exception 'Period % is out of range for a % goal', new.period, k using errcode = '22023';
    end if;
  end if;
  if auth.uid() is not null and public.goal_is_locked(coalesce(new.goal_id, old.goal_id)) and not public.is_admin() then
    raise exception 'This goal is under review or completed; ask leadership to reopen it' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create trigger validate_period_log before insert or delete on public.goal_period_logs
for each row execute function public.validate_period_log();

-- Milestones: contributors may only tick/untick; who/when is stamped server-side.
create or replace function public.guard_milestone_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if (new.label, new.position, new.goal_id) is distinct from (old.label, old.position, old.goal_id) then
      raise exception 'Only leadership can edit milestone names' using errcode = '42501';
    end if;
    if public.goal_is_locked(old.goal_id) then
      raise exception 'This goal is under review or completed; ask leadership to reopen it' using errcode = '42501';
    end if;
  end if;
  if new.done is distinct from old.done and auth.uid() is not null then
    new.done_by := case when new.done then public.current_profile_id() else null end;
    new.done_at := case when new.done then now() else null end;
  end if;
  return new;
end $$;
create trigger guard_milestone_update before update on public.goal_milestones
for each row execute function public.guard_milestone_update();

-- Counter entries keep goals.counter_value in sync (members cannot update goals directly).
create or replace function public.sync_counter_value() returns trigger
language plpgsql security definer set search_path = '' as $$
declare gid uuid := coalesce(new.goal_id, old.goal_id);
begin
  if tg_op = 'INSERT' then
    if (select kind from public.goals where id = gid) <> 'counter' then
      raise exception 'Amounts can only be added to counter goals' using errcode = '22023';
    end if;
    if auth.uid() is not null and public.goal_is_locked(gid) and not public.is_admin() then
      raise exception 'This goal is under review or completed; ask leadership to reopen it' using errcode = '42501';
    end if;
  end if;
  update public.goals g
     set counter_value = coalesce((select sum(e.amount) from public.goal_counter_entries e where e.goal_id = gid), 0)
   where g.id = gid;
  return null;
end $$;
create trigger sync_counter_value after insert or delete or update on public.goal_counter_entries
for each row execute function public.sync_counter_value();

-- ------------------------------------------------------------------ target check
create or replace function public.goal_target_met(gid uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare g public.goals; y public.years; n int; total int;
begin
  select * into g from public.goals where id = gid;
  if not found then return false; end if;
  select yr.* into y from public.years yr join public.boards b on b.year_id = yr.id where b.id = g.board_id;
  if g.kind = 'checklist' then
    select count(*), count(*) filter (where done) into total, n from public.goal_milestones where goal_id = gid;
    return total > 0 and n >= total;
  elsif g.kind = 'counter' then
    return g.counter_value >= g.target;
  elsif g.kind = 'weekly' then
    select count(distinct period) into n from public.goal_period_logs where goal_id = gid and period between 1 and 52;
    return n >= y.weekly_target;
  else
    select count(distinct period) into n from public.goal_period_logs where goal_id = gid and period between 1 and 12;
    return n >= y.monthly_target;
  end if;
end $$;

-- ------------------------------------------------------------------ workflow RPCs
-- Submit for review: group leader (own group) or admin, once the target is reached.
create or replace function public.submit_goal(p_goal uuid, p_note text default null)
returns public.goals language plpgsql security definer set search_path = '' as $$
declare g public.goals; grp uuid;
begin
  grp := public.goal_group_id(p_goal);
  if grp is null then raise exception 'Goal not found' using errcode = 'P0002'; end if;
  if not public.can_lead(grp) then
    raise exception 'Only a leader of this group can submit it for review' using errcode = '42501';
  end if;
  select * into g from public.goals where id = p_goal for update;
  if g.status not in ('active', 'returned') then
    raise exception 'Goal is already %', g.status using errcode = '22023';
  end if;
  if not public.goal_target_met(p_goal) then
    raise exception 'The target has not been reached yet' using errcode = '22023';
  end if;
  update public.goals set status = 'submitted', submitted_at = now(), submitted_by = public.current_profile_id()
   where id = p_goal returning * into g;
  if p_note is not null and length(trim(p_note)) > 0 then
    insert into public.comments (goal_id, author_id, body) values (p_goal, public.current_profile_id(), left(p_note, 2000));
  end if;
  perform public.notify_admins('approval_needed', 'Review requested: ' || g.title, '/boards?goal=' || g.id);
  return g;
end $$;

-- Approve or return: GovernMen admins only.
create or replace function public.review_goal(p_goal uuid, p_decision public.review_decision, p_note text default null)
returns public.goals language plpgsql security definer set search_path = '' as $$
declare g public.goals; grp uuid; me uuid := public.current_profile_id();
begin
  if not public.is_admin() then
    raise exception 'Only leadership can approve or return goals' using errcode = '42501';
  end if;
  select * into g from public.goals where id = p_goal for update;
  if not found then raise exception 'Goal not found' using errcode = 'P0002'; end if;
  if g.status <> 'submitted' then
    raise exception 'Only submitted goals can be reviewed (status is %)', g.status using errcode = '22023';
  end if;
  if p_decision = 'returned' and (p_note is null or length(trim(p_note)) = 0) then
    raise exception 'Please include a note explaining what is needed' using errcode = '22023';
  end if;
  insert into public.goal_reviews (goal_id, reviewer_id, decision, note) values (p_goal, me, p_decision, p_note);
  update public.goals
     set status = case when p_decision = 'approved' then 'approved'::public.goal_status else 'returned'::public.goal_status end,
         approved_at = case when p_decision = 'approved' then now() else null end,
         approved_by = case when p_decision = 'approved' then me else null end
   where id = p_goal returning * into g;
  grp := public.goal_group_id(p_goal);
  perform public.notify_group_leaders(grp,
    case when p_decision = 'approved' then 'goal_approved' else 'goal_returned' end,
    case when p_decision = 'approved' then 'Approved: ' else 'Returned: ' end || g.title,
    '/boards?goal=' || g.id);
  if g.assignee_profile_id is not null then
    perform public.notify(g.assignee_profile_id,
      case when p_decision = 'approved' then 'goal_approved' else 'goal_returned' end,
      case when p_decision = 'approved' then 'Approved: ' else 'Returned: ' end || g.title, '/boards?goal=' || g.id);
  end if;
  return g;
end $$;

create or replace function public.reopen_goal(p_goal uuid, p_note text default null)
returns public.goals language plpgsql security definer set search_path = '' as $$
declare g public.goals;
begin
  if not public.is_admin() then raise exception 'Only leadership can reopen goals' using errcode = '42501'; end if;
  update public.goals set status = 'active', approved_at = null, approved_by = null, submitted_at = null
   where id = p_goal returning * into g;
  if not found then raise exception 'Goal not found' using errcode = 'P0002'; end if;
  insert into public.comments (goal_id, author_id, body)
  values (p_goal, public.current_profile_id(), 'Reopened by leadership' || coalesce(': ' || p_note, ''));
  return g;
end $$;

-- Assign to a member of the group (or back to the team): leader of the group or admin.
create or replace function public.assign_goal(p_goal uuid, p_profile uuid)
returns public.goals language plpgsql security definer set search_path = '' as $$
declare g public.goals; grp uuid := public.goal_group_id(p_goal);
begin
  if grp is null then raise exception 'Goal not found' using errcode = 'P0002'; end if;
  if not public.can_lead(grp) then raise exception 'Only a leader of this group can assign goals' using errcode = '42501'; end if;
  if p_profile is not null and not exists (
    select 1 from public.group_memberships m where m.group_id = grp and m.profile_id = p_profile
  ) then
    raise exception 'Assignee must be a member of the group' using errcode = '22023';
  end if;
  update public.goals
     set assignee_profile_id = p_profile,
         assignee_type = case when p_profile is null then 'team'::public.assignee_type else 'member'::public.assignee_type end
   where id = p_goal returning * into g;
  if p_profile is not null then
    perform public.notify(p_profile, 'assignment', 'New assignment: ' || g.title, '/boards?goal=' || g.id);
  end if;
  return g;
end $$;

-- Leadership decides on a leader's proposed change. Accepting applies whitelisted fields.
create or replace function public.decide_change_proposal(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.goal_change_proposals;
begin
  if not public.is_admin() then raise exception 'Only leadership can decide proposals' using errcode = '42501'; end if;
  select * into pr from public.goal_change_proposals where id = p_id for update;
  if pr.status <> 'pending' then raise exception 'Proposal already decided' using errcode = '22023'; end if;
  if p_accept then
    update public.goals set
      title = coalesce(pr.changes ->> 'title', title),
      description = coalesce(pr.changes ->> 'description', description),
      why_it_matters = coalesce(pr.changes ->> 'why_it_matters', why_it_matters),
      completion_requirements = coalesce(pr.changes ->> 'completion_requirements', completion_requirements),
      target = coalesce((pr.changes ->> 'target')::numeric, target),
      deadline = coalesce((pr.changes ->> 'deadline')::date, deadline)
    where id = pr.goal_id;
  end if;
  update public.goal_change_proposals set status = case when p_accept then 'accepted'::public.proposal_status else 'declined'::public.proposal_status end,
    decided_by = public.current_profile_id(), decided_at = now() where id = p_id;
  perform public.notify(pr.proposed_by, 'proposal_decided',
    case when p_accept then 'Your goal change was accepted' else 'Your goal change was declined' end, '/boards?goal=' || pr.goal_id);
end $$;

-- Leadership decision on an event (approve / reject / return / mark completed).
create or replace function public.review_event(p_event uuid, p_decision public.event_status, p_note text default null)
returns public.events language plpgsql security definer set search_path = '' as $$
declare e public.events;
begin
  if not public.is_admin() then raise exception 'Only leadership can review events' using errcode = '42501'; end if;
  if p_decision not in ('approved', 'rejected', 'returned', 'completed') then
    raise exception 'Invalid decision' using errcode = '22023';
  end if;
  update public.events set status = p_decision where id = p_event returning * into e;
  if not found then raise exception 'Event not found' using errcode = 'P0002'; end if;
  insert into public.event_reviews (event_id, reviewer_id, decision, note) values (p_event, public.current_profile_id(), p_decision, p_note);
  if p_decision = 'completed' then
    update public.event_outcomes set verified_by = public.current_profile_id(), verified_at = now() where event_id = p_event;
  end if;
  perform public.notify_group_leaders(e.group_id, 'event_' || p_decision::text, initcap(p_decision::text) || ': ' || e.name, '/events?id=' || e.id);
  return e;
end $$;

-- Notify leadership about new proposals and helper groups about help requests.
create or replace function public.on_event_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'proposed' and (tg_op = 'INSERT' or old.status is distinct from 'proposed') then
    perform public.notify_admins('event_proposed', 'Event proposal: ' || new.name, '/events?id=' || new.id);
  elsif new.status = 'suggested' and tg_op = 'INSERT' then
    perform public.notify_group_leaders(new.group_id, 'event_suggested', 'Event idea from a member: ' || new.name, '/events?id=' || new.id);
  end if;
  return new;
end $$;
create trigger on_event_change after insert or update of status on public.events
for each row execute function public.on_event_change();

create or replace function public.on_help_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_group_leaders(new.group_id, 'help_request',
    'Help requested for: ' || (select name from public.events where id = new.event_id), '/events?id=' || new.event_id);
  return new;
end $$;
create trigger on_help_request after insert on public.event_help_requests
for each row execute function public.on_help_request();

create or replace function public.on_finance_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'pending' then
    perform public.notify_admins('finance_pending', 'Finance entry awaiting approval: $' || new.amount, '/finances');
  end if;
  return new;
end $$;
create trigger on_finance_insert after insert on public.finance_entries
for each row execute function public.on_finance_insert();

-- ------------------------------------------------------------------ aggregate reads
-- Anonymous progress counts for every board (no names), so ALL signed-in roles —
-- including the technical admin — can render board colors without seeing who did what.
create or replace function public.board_progress(p_board uuid default null)
returns table (goal_id uuid, logged_periods int[], milestones_done int, milestones_total int, volunteers int)
language sql stable security definer set search_path = '' as $$
  select g.id,
    coalesce((select array_agg(distinct l.period order by l.period) from public.goal_period_logs l where l.goal_id = g.id), '{}'),
    (select count(*) filter (where m.done)::int from public.goal_milestones m where m.goal_id = g.id),
    (select count(*)::int from public.goal_milestones m where m.goal_id = g.id),
    (select count(*)::int from public.goal_volunteers v where v.goal_id = g.id)
  from public.goals g
  where auth.uid() is not null and (p_board is null or g.board_id = p_board)
$$;

-- Activity feed used for participation (30-day) and contributor recognition.
-- Returns rows only for groups the caller may see individually (admin: all; leader: own groups;
-- member: only their own rows). Tech admins receive nothing.
create or replace function public.participation_activity(p_since timestamptz)
returns table (profile_id uuid, group_id uuid, kind text, "at" timestamptz)
language sql stable security definer set search_path = '' as $$
  with acts as (
    select l.logged_by as profile_id, public.goal_group_id(l.goal_id) as group_id, 'log' as kind, l.logged_at as "at"
      from public.goal_period_logs l where l.logged_at >= p_since
    union all
    select m.done_by, public.goal_group_id(m.goal_id), 'milestone', m.done_at
      from public.goal_milestones m where m.done and m.done_at >= p_since
    union all
    select e."by", public.goal_group_id(e.goal_id), 'counter', e."at" from public.goal_counter_entries e where e."at" >= p_since
    union all
    select v.uploaded_by, public.goal_group_id(v.goal_id), 'evidence', v."at" from public.evidence v where v."at" >= p_since
    union all
    select c.author_id, public.goal_group_id(c.goal_id), 'comment', c."at" from public.comments c where c."at" >= p_since
    union all
    select w.submitted_by, w.group_id, 'report', w."at" from public.weekly_reports w where w."at" >= p_since
  )
  select a.profile_id, a.group_id, a.kind, a."at" from acts a
  where a.profile_id is not null and not public.is_tech()
    and (public.is_admin() or public.is_leader_of(a.group_id) or a.profile_id = public.current_profile_id())
$$;

-- Ministry-wide aggregate numbers (safe for every role, incl. tech admin).
create or replace function public.ministry_aggregates(p_year uuid)
returns table (groups int, members int, goals int, approved int, submitted int, reports int, events_pending int)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*)::int from public.groups where active),
    (select count(*)::int from public.profiles where active and role <> 'tech'),
    (select count(*)::int from public.goals g join public.boards b on b.id = g.board_id where b.year_id = p_year),
    (select count(*)::int from public.goals g join public.boards b on b.id = g.board_id where b.year_id = p_year and g.status = 'approved'),
    (select count(*)::int from public.goals g join public.boards b on b.id = g.board_id where b.year_id = p_year and g.status = 'submitted'),
    (select count(*)::int from public.weekly_reports where year_id = p_year),
    (select count(*)::int from public.events where status = 'proposed')
  where auth.uid() is not null
$$;

grant execute on function public.submit_goal(uuid, text), public.review_goal(uuid, public.review_decision, text),
  public.reopen_goal(uuid, text), public.assign_goal(uuid, uuid), public.decide_change_proposal(uuid, boolean),
  public.review_event(uuid, public.event_status, text), public.board_progress(uuid),
  public.participation_activity(timestamptz), public.ministry_aggregates(uuid), public.goal_target_met(uuid)
  to authenticated;
revoke execute on function public.submit_goal(uuid, text), public.review_goal(uuid, public.review_decision, text),
  public.reopen_goal(uuid, text), public.assign_goal(uuid, uuid), public.decide_change_proposal(uuid, boolean),
  public.review_event(uuid, public.event_status, text), public.board_progress(uuid),
  public.participation_activity(timestamptz), public.ministry_aggregates(uuid), public.goal_target_met(uuid)
  from anon, public;

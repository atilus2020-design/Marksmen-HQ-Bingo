-- Marksmen HQ: identity helpers, Row Level Security, privilege guards.
-- Rule: the database is the security boundary. The UI only hides what RLS already blocks.

-- ------------------------------------------------------------------ identity helpers
-- SECURITY DEFINER so policies can call them without recursive RLS evaluation.

create or replace function public.current_profile_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.user_id = auth.uid() and p.active
$$;

create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.user_id = auth.uid() and p.active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'admin' from public.profiles p where p.user_id = auth.uid() and p.active), false)
$$;

create or replace function public.is_tech() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'tech' from public.profiles p where p.user_id = auth.uid() and p.active), false)
$$;

create or replace function public.is_member_of(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_memberships m
    join public.profiles p on p.id = m.profile_id
    where m.group_id = gid and p.user_id = auth.uid() and p.active and p.role <> 'tech'
  )
$$;

create or replace function public.is_leader_of(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_memberships m
    join public.profiles p on p.id = m.profile_id
    where m.group_id = gid and m.is_leader and p.user_id = auth.uid() and p.active and p.role <> 'tech'
  )
$$;

create or replace function public.goal_group_id(gid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select b.group_id from public.goals g join public.boards b on b.id = g.board_id where g.id = gid
$$;

create or replace function public.event_group_id(eid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select e.group_id from public.events e where e.id = eid
$$;

/** Private group data (logs, evidence, comments, reports, finances): admins + group members. Never tech. */
create or replace function public.can_view_group(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not public.is_tech() and (public.is_admin() or public.is_member_of(gid))
$$;

/** Record progress on a goal: admins, or members of the goal's group. */
create or replace function public.can_contribute(goal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or public.is_member_of(public.goal_group_id(goal))
$$;

create or replace function public.can_lead(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or public.is_leader_of(gid)
$$;

create or replace function public.try_uuid(t text) returns uuid
language plpgsql immutable as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

-- ------------------------------------------------------------------ new user → profile
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, full_name, email, is_sample)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.email,
    coalesce((new.raw_user_meta_data ->> 'is_sample')::boolean, false)
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------ privilege guards
-- Prevent privilege escalation: only admins change roles; tech admins may manage
-- accounts but can never grant/revoke admin or change their own role.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if; -- service role / migrations
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot change' using errcode = '42501';
  end if;
  if (new.role, new.active, new.is_sample) is distinct from (old.role, old.active, old.is_sample) then
    if public.is_admin() then
      if old.user_id = auth.uid() and new.role <> 'admin' then
        raise exception 'Admins cannot remove their own admin role' using errcode = '42501';
      end if;
    elsif public.is_tech() then
      if old.user_id = auth.uid() or old.role = 'admin' or new.role = 'admin' then
        raise exception 'Technical admins cannot grant/revoke admin or change their own role' using errcode = '42501';
      end if;
    else
      raise exception 'Only administrators can change roles' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger guard_profile_update before update on public.profiles
for each row execute function public.guard_profile_update();

-- ------------------------------------------------------------------ enable RLS everywhere
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','groups','group_memberships','years','boards','goals','goal_milestones','goal_period_logs',
    'goal_counter_entries','goal_volunteers','goal_reviews','goal_change_proposals','evidence','comments',
    'weekly_reports','events','event_help_requests','event_reviews','event_outcomes','event_documents',
    'finance_entries','badges','badge_awards','announcements','notifications','audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- anon gets nothing. Every policy below is `to authenticated`.
revoke all on all tables in schema public from anon;

-- ------------------------------------------------------------------ profiles
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = auth.uid() or public.is_admin() or public.is_tech())
  with check (user_id = auth.uid() or public.is_admin() or public.is_tech());

-- ------------------------------------------------------------------ org structure (admin managed)
create policy groups_select on public.groups for select to authenticated using (true);
create policy groups_write on public.groups for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy memberships_select on public.group_memberships for select to authenticated using (true);
create policy memberships_write on public.group_memberships for all to authenticated
  using (public.is_admin() or public.is_tech()) with check (public.is_admin() or public.is_tech());

create policy years_select on public.years for select to authenticated using (true);
create policy years_write on public.years for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy boards_select on public.boards for select to authenticated using (true);
create policy boards_write on public.boards for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------------ goals
-- Everyone signed in sees every board. Only admins edit official goals directly;
-- workflow transitions (submit/review/assign/reopen) go through SECURITY DEFINER RPCs.
create policy goals_select on public.goals for select to authenticated using (true);
create policy goals_admin_write on public.goals for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy milestones_select on public.goal_milestones for select to authenticated using (true);
create policy milestones_admin_write on public.goal_milestones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy milestones_contributor_update on public.goal_milestones for update to authenticated
  using (public.can_contribute(goal_id)) with check (public.can_contribute(goal_id));

create policy period_logs_select on public.goal_period_logs for select to authenticated
  using (public.can_view_group(public.goal_group_id(goal_id)));
create policy period_logs_insert on public.goal_period_logs for insert to authenticated
  with check (public.can_contribute(goal_id) and logged_by = public.current_profile_id());
create policy period_logs_delete on public.goal_period_logs for delete to authenticated
  using (public.can_contribute(goal_id));

create policy counter_select on public.goal_counter_entries for select to authenticated
  using (public.can_view_group(public.goal_group_id(goal_id)));
create policy counter_insert on public.goal_counter_entries for insert to authenticated
  with check (public.can_contribute(goal_id) and "by" = public.current_profile_id());
create policy counter_delete on public.goal_counter_entries for delete to authenticated
  using (public.is_admin() or ("by" = public.current_profile_id() and public.can_contribute(goal_id)));

create policy volunteers_select on public.goal_volunteers for select to authenticated using (true);
create policy volunteers_insert on public.goal_volunteers for insert to authenticated
  with check (
    (profile_id = public.current_profile_id() and public.can_contribute(goal_id))
    or public.can_lead(public.goal_group_id(goal_id))
  );
create policy volunteers_delete on public.goal_volunteers for delete to authenticated
  using (profile_id = public.current_profile_id() or public.can_lead(public.goal_group_id(goal_id)));

create policy reviews_select on public.goal_reviews for select to authenticated
  using (public.can_view_group(public.goal_group_id(goal_id)));
-- inserts only via review_goal() RPC (security definer)

create policy proposals_select on public.goal_change_proposals for select to authenticated
  using (public.can_lead(public.goal_group_id(goal_id)));
create policy proposals_insert on public.goal_change_proposals for insert to authenticated
  with check (public.is_leader_of(public.goal_group_id(goal_id)) and proposed_by = public.current_profile_id() and status = 'pending');
create policy proposals_admin_update on public.goal_change_proposals for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy evidence_select on public.evidence for select to authenticated
  using (public.can_view_group(public.goal_group_id(goal_id)));
create policy evidence_insert on public.evidence for insert to authenticated
  with check (public.can_contribute(goal_id) and uploaded_by = public.current_profile_id());
create policy evidence_delete on public.evidence for delete to authenticated
  using (public.is_admin() or (uploaded_by = public.current_profile_id() and public.can_contribute(goal_id)));

create policy comments_select on public.comments for select to authenticated
  using (public.can_view_group(public.goal_group_id(goal_id)));
create policy comments_insert on public.comments for insert to authenticated
  with check (public.can_contribute(goal_id) and author_id = public.current_profile_id());
create policy comments_delete on public.comments for delete to authenticated
  using (public.is_admin() or author_id = public.current_profile_id());

-- ------------------------------------------------------------------ reports
create policy reports_select on public.weekly_reports for select to authenticated using (public.can_view_group(group_id));
create policy reports_insert on public.weekly_reports for insert to authenticated
  with check (public.can_lead(group_id) and submitted_by = public.current_profile_id());
create policy reports_update on public.weekly_reports for update to authenticated
  using (public.can_lead(group_id)) with check (public.can_lead(group_id));

-- ------------------------------------------------------------------ events
create policy events_select on public.events for select to authenticated
  using (
    status in ('approved', 'completed')
    or public.can_view_group(group_id)
    or exists (select 1 from public.event_help_requests h where h.event_id = events.id and public.is_member_of(h.group_id))
  );
create policy events_insert on public.events for insert to authenticated
  with check (
    proposed_by = public.current_profile_id() and (
      public.is_admin()
      or (public.is_leader_of(group_id) and status in ('suggested', 'proposed'))
      or (public.is_member_of(group_id) and status = 'suggested')
    )
  );
create policy events_update on public.events for update to authenticated
  using (public.can_lead(group_id)) with check (public.can_lead(group_id));
create policy events_delete on public.events for delete to authenticated using (public.is_admin());

create or replace function public.guard_event_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  -- Leaders may revise suggestions/proposals and (re)submit; leadership decides the rest.
  if new.status is distinct from old.status
     and not (old.status in ('suggested', 'returned', 'proposed') and new.status in ('proposed', 'suggested')) then
    raise exception 'Only leadership can % an event', new.status using errcode = '42501';
  end if;
  if old.status in ('approved', 'rejected', 'completed') and new.status = old.status
     and (new.name, new.date, new.budget) is distinct from (old.name, old.date, old.budget) then
    raise exception 'Approved events can only be changed by leadership' using errcode = '42501';
  end if;
  if new.group_id is distinct from old.group_id then
    raise exception 'Cannot move an event to another group' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_event_update before update on public.events
for each row execute function public.guard_event_update();

create policy help_select on public.event_help_requests for select to authenticated using (true);
create policy help_insert on public.event_help_requests for insert to authenticated
  with check (public.can_lead(public.event_group_id(event_id)));
create policy help_update on public.event_help_requests for update to authenticated
  using (public.can_lead(group_id) or public.can_lead(public.event_group_id(event_id)))
  with check (public.can_lead(group_id) or public.can_lead(public.event_group_id(event_id)));
create policy help_delete on public.event_help_requests for delete to authenticated
  using (public.can_lead(public.event_group_id(event_id)));

create policy event_reviews_select on public.event_reviews for select to authenticated
  using (public.can_view_group(public.event_group_id(event_id)));
create policy event_reviews_insert on public.event_reviews for insert to authenticated
  with check (public.is_admin() and reviewer_id = public.current_profile_id());

create policy outcomes_select on public.event_outcomes for select to authenticated
  using (public.can_view_group(public.event_group_id(event_id)));
create policy outcomes_write on public.event_outcomes for insert to authenticated
  with check (public.can_lead(public.event_group_id(event_id)) and verified_by is null);
create policy outcomes_update on public.event_outcomes for update to authenticated
  using (public.can_lead(public.event_group_id(event_id)))
  with check (public.is_admin() or verified_by is null);

create policy event_docs_select on public.event_documents for select to authenticated
  using (public.can_view_group(public.event_group_id(event_id)));
create policy event_docs_write on public.event_documents for all to authenticated
  using (public.can_lead(public.event_group_id(event_id))) with check (public.can_lead(public.event_group_id(event_id)));

-- ------------------------------------------------------------------ finance (hidden from tech admin)
create policy finance_select on public.finance_entries for select to authenticated using (public.can_view_group(group_id));
create policy finance_insert on public.finance_entries for insert to authenticated
  with check (public.can_lead(group_id) and created_by = public.current_profile_id());
create policy finance_admin_update on public.finance_entries for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy finance_admin_delete on public.finance_entries for delete to authenticated using (public.is_admin());

-- Admin entries are auto-approved; leader entries are always pending.
create or replace function public.finance_set_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() then
    new.status := 'approved';
    new.approved_by := public.current_profile_id();
    new.approved_at := now();
  elsif auth.uid() is not null then
    new.status := 'pending';
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end $$;
create trigger finance_set_status before insert on public.finance_entries
for each row execute function public.finance_set_status();

-- ------------------------------------------------------------------ recognition & comms
create policy badges_select on public.badges for select to authenticated using (true);
create policy badges_write on public.badges for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy awards_select on public.badge_awards for select to authenticated using (true);
create policy awards_write on public.badge_awards for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy announcements_select on public.announcements for select to authenticated using (true);
create policy announcements_write on public.announcements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = public.current_profile_id());
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = public.current_profile_id()) with check (recipient_id = public.current_profile_id());
create policy notifications_delete on public.notifications for delete to authenticated
  using (recipient_id = public.current_profile_id());

create policy audit_select on public.audit_log for select to authenticated using (public.is_admin());

-- ------------------------------------------------------------------ table grants for authenticated
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.audit_log from authenticated;
revoke insert, update, delete on public.goal_reviews from authenticated;
revoke insert, delete on public.profiles from authenticated;
grant usage, select on all sequences in schema public to authenticated;

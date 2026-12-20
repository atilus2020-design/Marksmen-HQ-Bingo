-- Marksmen HQ: audit trail, private storage, admin maintenance functions, reminders.

-- ------------------------------------------------------------------ audit log
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  rid := case when tg_op = 'DELETE' then (to_jsonb(old) ->> 'id')::uuid else (to_jsonb(new) ->> 'id')::uuid end;
  insert into public.audit_log (actor_id, table_name, row_id, action, before, after)
  values (
    public.current_profile_id(),
    tg_table_name,
    rid,
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','groups','group_memberships','years','boards','goals','goal_milestones','goal_period_logs',
    'goal_counter_entries','goal_volunteers','goal_reviews','goal_change_proposals','evidence','comments',
    'weekly_reports','events','event_help_requests','event_reviews','event_outcomes','event_documents',
    'finance_entries','badge_awards','announcements'
  ] loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ private storage
-- Paths:  evidence/{goal_id}/{uuid}.{ext}   receipts/{group_id}/{uuid}.{ext}   event-docs/{event_id}/{uuid}.{ext}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('evidence', 'evidence', false, 26214400,
    array['image/jpeg','image/png','image/webp','image/heic','video/mp4','video/quicktime','application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/plain']),
  ('receipts', 'receipts', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf']),
  ('event-docs', 'event-docs', false, 10485760,
    array['image/jpeg','image/png','image/webp','application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy evidence_read on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and public.can_view_group(public.goal_group_id(public.try_uuid((storage.foldername(name))[1]))));
create policy evidence_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'evidence' and public.can_contribute(public.try_uuid((storage.foldername(name))[1])));
create policy evidence_remove on storage.objects for delete to authenticated
  using (bucket_id = 'evidence' and (public.is_admin() or (owner_id = auth.uid()::text)));

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.can_view_group(public.try_uuid((storage.foldername(name))[1])));
create policy receipts_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.can_lead(public.try_uuid((storage.foldername(name))[1])));

create policy event_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'event-docs' and public.can_view_group(public.event_group_id(public.try_uuid((storage.foldername(name))[1]))));
create policy event_docs_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'event-docs' and public.can_lead(public.event_group_id(public.try_uuid((storage.foldername(name))[1]))));

-- ------------------------------------------------------------------ admin: new year from template
-- Copies every board of `p_from` into a new year `p_to`, resetting progress and shifting deadlines.
create or replace function public.create_year_from_template(p_from int, p_to int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare src public.years; new_year uuid; b record; nb uuid; g record; ng uuid; shift int := p_to - p_from;
begin
  if not public.is_admin() then raise exception 'Only leadership can create a year' using errcode = '42501'; end if;
  select * into src from public.years where year = p_from;
  if not found then raise exception 'Template year % not found', p_from using errcode = 'P0002'; end if;
  if exists (select 1 from public.years where year = p_to) then
    raise exception 'Year % already exists', p_to using errcode = '23505';
  end if;
  insert into public.years (year, weekly_target, monthly_target, on_track_pct, attention_pct,
    points_per_goal, points_per_bingo, points_per_log, retention_years)
  values (p_to, src.weekly_target, src.monthly_target, src.on_track_pct, src.attention_pct,
    src.points_per_goal, src.points_per_bingo, src.points_per_log, src.retention_years)
  returning id into new_year;

  for b in select * from public.boards where year_id = src.id loop
    insert into public.boards (year_id, group_id, categories, timelines, free_cells)
    values (new_year, b.group_id, b.categories, b.timelines, b.free_cells) returning id into nb;
    for g in select * from public.goals where board_id = b.id loop
      insert into public.goals (board_id, "row", col, category, timeline, title, description, why_it_matters, kind,
        target, unit, deadline, completion_requirements, evidence_types, requires_approval, sensitive, assignee_type)
      values (nb, g."row", g.col, g.category, g.timeline, g.title, g.description, g.why_it_matters, g.kind,
        g.target, g.unit, case when g.deadline is null then null else (g.deadline + make_interval(years => shift))::date end,
        g.completion_requirements, g.evidence_types, g.requires_approval, g.sensitive, 'team')
      returning id into ng;
      insert into public.goal_milestones (goal_id, label, position)
      select ng, m.label, m.position from public.goal_milestones m where m.goal_id = g.id;
    end loop;
  end loop;
  return new_year;
end $$;

-- ------------------------------------------------------------------ admin: clear sample data
create or replace function public.clear_sample_data()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare sample uuid[]; n_users int;
begin
  if not public.is_admin() then raise exception 'Only leadership can clear sample data' using errcode = '42501'; end if;
  select coalesce(array_agg(id), '{}') into sample from public.profiles where is_sample;
  if public.current_profile_id() = any (sample) then
    raise exception 'You are signed in as a sample user. Sign in with a real admin account first.' using errcode = '42501';
  end if;
  delete from public.goal_period_logs where logged_by = any (sample);
  delete from public.goal_counter_entries where "by" = any (sample);
  delete from public.evidence where uploaded_by = any (sample);
  delete from public.comments where author_id = any (sample);
  delete from public.weekly_reports where submitted_by = any (sample);
  delete from public.finance_entries where created_by = any (sample);
  delete from public.events where proposed_by = any (sample);
  delete from public.announcements where author_id = any (sample);
  update public.goal_milestones set done = false, done_by = null, done_at = null where done_by = any (sample);
  update public.goals set status = 'active', approved_at = null, approved_by = null, submitted_at = null, submitted_by = null
   where approved_by = any (sample) or submitted_by = any (sample);
  delete from public.goal_reviews where reviewer_id = any (sample);
  update public.goals set counter_value = coalesce((select sum(e.amount) from public.goal_counter_entries e where e.goal_id = goals.id), 0)
   where kind = 'counter';
  update public.goals set assignee_profile_id = null, assignee_type = 'team' where assignee_profile_id = any (sample);
  select count(*) into n_users from public.profiles where is_sample;
  delete from auth.users where id in (select user_id from public.profiles where is_sample and user_id is not null);
  delete from public.profiles where is_sample;
  return jsonb_build_object('removed_users', n_users);
end $$;

grant execute on function public.create_year_from_template(int, int), public.clear_sample_data() to authenticated;
revoke execute on function public.create_year_from_template(int, int), public.clear_sample_data() from anon, public;

-- ------------------------------------------------------------------ weekly report reminders
-- Queues an in-app notification for each leader whose group has not filed last week's report.
-- Email delivery of notifications is handled by the Netlify scheduled function `send-notification-emails`.
create or replace function public.queue_weekly_reminders()
returns int language plpgsql security definer set search_path = '' as $$
declare y public.years; wk int; n int := 0; today date;
begin
  select * into y from public.years where is_current limit 1;
  if not found then return 0; end if;
  today := coalesce(y.as_of_override, current_date);
  wk := greatest(1, ((today - make_date(y.year, 1, 1)) / 7));
  if extract(year from today)::int <> y.year then return 0; end if;
  insert into public.notifications (recipient_id, kind, title, link)
  select m.profile_id, 'report_due', 'Weekly report for week ' || wk || ' is due', '/reports'
  from public.group_memberships m
  join public.groups g on g.id = m.group_id and g.active
  where m.is_leader
    and not exists (select 1 from public.weekly_reports r where r.group_id = m.group_id and r.year_id = y.id and r.week = wk);
  get diagnostics n = row_count;

  -- Behind-schedule nudges for assignees of overdue one-time goals (once per week).
  insert into public.notifications (recipient_id, kind, title, link)
  select g.assignee_profile_id, 'behind', 'Behind schedule: ' || g.title, '/boards?goal=' || g.id
  from public.goals g join public.boards b on b.id = g.board_id
  where b.year_id = y.id and g.assignee_profile_id is not null and g.status in ('active', 'returned')
    and g.deadline is not null and g.deadline < today;
  return n;
end $$;
revoke execute on function public.queue_weekly_reminders() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('marksmen-weekly-reminders', '0 13 * * 1', 'select public.queue_weekly_reminders()');
exception when others then
  raise notice 'pg_cron not available (%). Weekly reminders can be triggered by the Netlify scheduled function instead.', sqlerrm;
end $$;

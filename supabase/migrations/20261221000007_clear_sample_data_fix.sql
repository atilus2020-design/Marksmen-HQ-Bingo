-- Clear sample data: also undo the sample reviews' effect on goals and remove sample badge awards.
-- Before: a goal "returned" by the sample admin stayed returned after its review was deleted,
-- and the sample Innovation Award stayed on the leaderboard.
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
  delete from public.badge_awards where awarded_by = any (sample) or profile_id = any (sample);
  update public.goal_milestones set done = false, done_by = null, done_at = null where done_by = any (sample);
  -- Goals whose current state came from a sample person (submitted, approved or returned by one)
  -- go back to active, unless a real person has reviewed them since.
  update public.goals g set status = 'active', approved_at = null, approved_by = null, submitted_at = null, submitted_by = null
   where g.status <> 'active' and (
     g.approved_by = any (sample) or g.submitted_by = any (sample)
     or exists (select 1 from public.goal_reviews r where r.goal_id = g.id and r.reviewer_id = any (sample))
   )
   and not exists (select 1 from public.goal_reviews r where r.goal_id = g.id and not (r.reviewer_id = any (sample)));
  delete from public.goal_reviews where reviewer_id = any (sample);
  update public.goals set counter_value = coalesce((select sum(e.amount) from public.goal_counter_entries e where e.goal_id = goals.id), 0)
   where kind = 'counter';
  update public.goals set assignee_profile_id = null, assignee_type = 'team' where assignee_profile_id = any (sample);
  select count(*) into n_users from public.profiles where is_sample;
  delete from auth.users where id in (select user_id from public.profiles where is_sample and user_id is not null);
  delete from public.profiles where is_sample;
  return jsonb_build_object('removed_users', n_users);
end $$;

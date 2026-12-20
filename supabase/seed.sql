-- Marksmen HQ seed: six groups, six 2027 boards (22 goals + 3 free spaces each),
-- badges, and CLEARLY MARKED SAMPLE users + demo progress.
--
-- Everything created by sample users is removed by Admin Settings → "Clear sample data"
-- (public.clear_sample_data()). Sample accounts all use the domain @sample.marksmen.test
-- and the password  Marksmen-Sample-2027!  — never use them in production.
--
-- NOTE: Media Team goals follow the specification. The other five boards hold
-- PLACEHOLDER goals written to the same pattern; replace them by importing the
-- ministry's Excel workbooks (Admin Settings → Import goals).

-- ------------------------------------------------------------------ groups
insert into public.groups (name, short_name, purpose, color, sort_order, is_leadership) values
  ('mARK''s GovernMen', 'GovernMen', 'Ministry leadership: strategy, oversight, accountability and approvals.', '#123C59', 0, true),
  ('Marksmen Media Team', 'Media', 'Advertising, content and promotion.', '#167DB0', 1, false),
  ('Food & Fellowship', 'Food', 'Food service and hospitality.', '#C2410C', 2, false),
  ('Evangelism & Community', 'Evangelism', 'Outreach and newcomer retention.', '#7C3AED', 3, false),
  ('Grounds & Gardening', 'Grounds', 'Beautification and maintenance.', '#27966B', 4, false),
  ('Financial Minds', 'Finance', 'Financial education.', '#D4A843', 5, false);

-- ------------------------------------------------------------------ year + boards
insert into public.years (year, is_current, as_of_override)
values (2027, true, '2027-05-15'); -- demo as-of date; clear it in Admin Settings before launch

insert into public.boards (year_id, group_id, categories)
select y.id, g.id, c.cats
from public.years y
cross join lateral (values
  ('GovernMen',  array['Vision & Strategy','Leadership Development','Ministry Events','Kingdom Impact','Accountability']),
  ('Media',      array['Meetings','Content Creation','Events','Impact','Engagement']),
  ('Food',       array['Meetings','Culinary Creativity','Events','Impact','Stewardship']),
  ('Evangelism', array['Meetings','Outreach','Events','Impact','Retention']),
  ('Grounds',    array['Meetings','Beautification','Events','Impact','Maintenance']),
  ('Finance',    array['Meetings','Financial Literacy','Events','Impact','Financial Discipline'])
) as c(short, cats)
join public.groups g on g.short_name = c.short
where y.year = 2027;

-- ------------------------------------------------------------------ goals
-- DSL: (group, row, col, title, code, n, noun_or_unit, sensitive)
--   code 'c' = checklist with n milestones named "<noun> 1..n"
--   code 's' = single deliverable → steps Plan approved / Work completed / Evidence uploaded
--   code 'n' = numeric counter with target n and unit
--   rows 4 and 5 are always weekly / monthly recurring goals
create temporary table seed_goals (grp text, r int, c int, title text, code text, n numeric, noun text, sensitive boolean default false);
insert into seed_goals values
-- Marksmen Media Team (from the specification, row-major)
('Media',1,1,'2 production review huddles','c',2,'Huddle',false),
('Media',1,2,'3 Chase Hayes commercials','c',3,'Commercial',false),
('Media',1,3,'Cover 5 major events','c',5,'Event',false),
('Media',1,4,'Feature 8 different men','c',8,'Feature',false),
('Media',1,5,'25 campaign responses','n',25,'responses',false),
('Media',2,1,'2 cross-training sessions','c',2,'Session',false),
('Media',2,2,'Build a brand kit','s',1,null,false),
('Media',2,3,'Run a fundraiser','s',1,null,false),
('Media',2,4,'15 feedback responses','n',15,'responses',false),
('Media',2,5,'2 interactive campaigns','c',2,'Campaign',false),
('Media',3,1,'Create team workflow','s',1,null,false),
('Media',3,2,'3 short-form ads','c',3,'Ad',false),
('Media',3,3,'Launch a promo campaign','s',1,null,false),
('Media',3,4,'Train 2 contributors','c',2,'Contributor',false),
('Media',4,1,'Weekly team huddle','w',0,null,false),
('Media',4,2,'Create 1 asset','w',0,null,false),
('Media',4,3,'Check promo readiness','w',0,null,false),
('Media',4,4,'Highlight a member','w',0,null,false),
('Media',4,5,'Engage the audience','w',0,null,false),
('Media',5,1,'Creative review','m',0,null,false),
('Media',5,2,'Test a new format','m',0,null,false),
('Media',5,4,'Share an impact insight','m',0,null,false),
-- Food & Fellowship (placeholder until workbook import)
('Food',1,1,'Hold 2 kitchen planning summits','c',2,'Summit',false),
('Food',1,2,'Launch 4 signature dishes','c',4,'Dish',false),
('Food',1,3,'Host 6 fellowship meals','c',6,'Meal',false),
('Food',1,4,'Serve 500 plates','n',500,'plates',false),
('Food',1,5,'Raise $1,500 for kitchen upgrades','n',1500,'dollars',false),
('Food',2,1,'2 food safety trainings','c',2,'Training',false),
('Food',2,2,'Create a ministry cookbook draft','s',1,null,false),
('Food',2,3,'Run a fundraiser breakfast','s',1,null,false),
('Food',2,4,'Collect 15 feedback cards','n',15,'cards',false),
('Food',2,5,'Inventory & restock the pantry','s',1,null,false),
('Food',3,1,'Set the serving rotation','s',1,null,false),
('Food',3,2,'Test 3 new recipes','c',3,'Recipe',false),
('Food',3,3,'Plan the Easter fellowship','s',1,null,false),
('Food',3,4,'Recruit 2 new servers','c',2,'Server',false),
('Food',4,1,'Weekly kitchen huddle','w',0,null,false),
('Food',4,2,'Prep a weekly special','w',0,null,false),
('Food',4,3,'Set up Sunday fellowship','w',0,null,false),
('Food',4,4,'Welcome a guest at the table','w',0,null,false),
('Food',4,5,'Clean & reset the kitchen','w',0,null,false),
('Food',5,1,'Monthly menu planning','m',0,null,false),
('Food',5,2,'Try a new dish','m',0,null,false),
('Food',5,4,'Share a fellowship story','m',0,null,false),
-- Evangelism & Community (placeholder)
('Evangelism',1,1,'2 outreach strategy retreats','c',2,'Retreat',false),
('Evangelism',1,2,'Distribute 1,000 invitations','n',1000,'invitations',false),
('Evangelism',1,3,'Host 4 community events','c',4,'Event',false),
('Evangelism',1,4,'Connect 50 newcomers','n',50,'newcomers',true),
('Evangelism',1,5,'Retain 20 newcomers for 3+ months','n',20,'newcomers',true),
('Evangelism',2,1,'2 witness training sessions','c',2,'Session',false),
('Evangelism',2,2,'Adopt a neighborhood block','s',1,null,false),
('Evangelism',2,3,'Run a community service day','s',1,null,false),
('Evangelism',2,4,'Gather 15 anonymous testimonies','n',15,'testimonies',true),
('Evangelism',2,5,'Launch a newcomer follow-up plan','s',1,null,true),
('Evangelism',3,1,'Map outreach zones','s',1,null,false),
('Evangelism',3,2,'Prayer walk 3 neighborhoods','c',3,'Walk',false),
('Evangelism',3,3,'Plan a back-to-school drive','s',1,null,false),
('Evangelism',3,4,'Train 2 greeters','c',2,'Greeter',false),
('Evangelism',4,1,'Weekly outreach huddle','w',0,null,false),
('Evangelism',4,2,'Make a community contact','w',0,null,true),
('Evangelism',4,3,'Prep the Sunday welcome','w',0,null,false),
('Evangelism',4,4,'Pray for the city','w',0,null,false),
('Evangelism',4,5,'Follow up with a newcomer','w',0,null,true),
('Evangelism',5,1,'Monthly outreach review','m',0,null,false),
('Evangelism',5,2,'Serve with a local partner','m',0,null,false),
('Evangelism',5,4,'Report impact numbers','m',0,null,true),
-- Grounds & Gardening (placeholder)
('Grounds',1,1,'2 grounds master-plan reviews','c',2,'Review',false),
('Grounds',1,2,'Plant 3 flower beds','c',3,'Bed',false),
('Grounds',1,3,'Host 2 workday Saturdays','c',2,'Workday',false),
('Grounds',1,4,'Volunteer 200 service hours','n',200,'hours',false),
('Grounds',1,5,'Complete annual equipment service','s',1,null,false),
('Grounds',2,1,'2 safety walk-throughs','c',2,'Walk-through',false),
('Grounds',2,2,'Refresh the entrance landscaping','s',1,null,false),
('Grounds',2,3,'Run a spring clean-up day','s',1,null,false),
('Grounds',2,4,'Recruit 10 helping hands','n',10,'volunteers',false),
('Grounds',2,5,'Repaint the parking lines','s',1,null,false),
('Grounds',3,1,'Create the mowing schedule','s',1,null,false),
('Grounds',3,2,'Prune 3 problem areas','c',3,'Area',false),
('Grounds',3,3,'Plan the Easter grounds prep','s',1,null,false),
('Grounds',3,4,'Train 2 equipment operators','c',2,'Operator',false),
('Grounds',4,1,'Weekly crew check-in','w',0,null,false),
('Grounds',4,2,'Tidy a garden bed','w',0,null,false),
('Grounds',4,3,'Prep the grounds for Sunday','w',0,null,false),
('Grounds',4,4,'Pick up litter on campus','w',0,null,false),
('Grounds',4,5,'Inspect tools & equipment','w',0,null,false),
('Grounds',5,1,'Monthly grounds review','m',0,null,false),
('Grounds',5,2,'Add a seasonal touch','m',0,null,false),
('Grounds',5,4,'Share before & after photos','m',0,null,false),
-- Financial Minds (placeholder; impact is sensitive)
('Finance',1,1,'2 curriculum planning sessions','c',2,'Session',false),
('Finance',1,2,'Teach a 4-part budgeting series','c',4,'Part',false),
('Finance',1,3,'Host 3 financial workshops','c',3,'Workshop',false),
('Finance',1,4,'Help 25 men build a budget','n',25,'men',true),
('Finance',1,5,'Raise $1,000 toward scholarships','n',1000,'dollars',false),
('Finance',2,1,'2 guest expert sessions','c',2,'Session',false),
('Finance',2,2,'Publish a debt-freedom guide','s',1,null,false),
('Finance',2,3,'Run a money-and-faith seminar','s',1,null,false),
('Finance',2,4,'Collect 15 anonymous success stories','n',15,'stories',true),
('Finance',2,5,'Launch a savings challenge','s',1,null,true),
('Finance',3,1,'Survey the men''s financial needs','s',1,null,true),
('Finance',3,2,'Share 3 stewardship devotionals','c',3,'Devotional',false),
('Finance',3,3,'Plan the tax-season clinic','s',1,null,false),
('Finance',3,4,'Certify 2 coaches','c',2,'Coach',false),
('Finance',4,1,'Weekly team huddle','w',0,null,false),
('Finance',4,2,'Post a money tip','w',0,null,false),
('Finance',4,3,'Prep the Sunday resource table','w',0,null,false),
('Finance',4,4,'Encourage an accountability partner','w',0,null,true),
('Finance',4,5,'Track the team budget','w',0,null,false),
('Finance',5,1,'Monthly lesson review','m',0,null,false),
('Finance',5,2,'Review a financial tool','m',0,null,false),
('Finance',5,4,'Share an anonymous win','m',0,null,true),
-- mARK's GovernMen (placeholder until its workbook is imported)
('GovernMen',1,1,'Set the 2028 vision','s',1,null,false),
('GovernMen',1,2,'Develop 5 new leaders','c',5,'Leader',false),
('GovernMen',1,3,'Hold the annual Men''s Conference','s',1,null,false),
('GovernMen',1,4,'Reach 100 men in ministry','n',100,'men',false),
('GovernMen',1,5,'Complete 2 ministry audits','c',2,'Audit',false),
('GovernMen',2,1,'Midyear strategy retreat','s',1,null,false),
('GovernMen',2,2,'Run a leadership bootcamp','s',1,null,false),
('GovernMen',2,3,'Host a family fun day','s',1,null,false),
('GovernMen',2,4,'Launch 2 cross-group projects','c',2,'Project',false),
('GovernMen',2,5,'Review all group budgets','s',1,null,false),
('GovernMen',3,1,'Approve all group boards','s',1,null,false),
('GovernMen',3,2,'Confirm every group leader','s',1,null,false),
('GovernMen',3,3,'Plan the Easter men''s breakfast','s',1,null,false),
('GovernMen',3,4,'Kick off the prayer chain','s',1,null,false),
('GovernMen',4,1,'Weekly leadership huddle','w',0,null,false),
('GovernMen',4,2,'Encourage a group leader','w',0,null,false),
('GovernMen',4,3,'Clear submissions & approvals','w',0,null,false),
('GovernMen',4,4,'Pray for the brotherhood','w',0,null,false),
('GovernMen',4,5,'Check the weekly reports','w',0,null,false),
('GovernMen',5,1,'Monthly ministry review','m',0,null,false),
('GovernMen',5,2,'Spotlight a group','m',0,null,false),
('GovernMen',5,4,'Share a ministry milestone','m',0,null,false);

insert into public.goals (board_id, "row", col, category, timeline, title, description, why_it_matters, kind, target, unit,
  deadline, completion_requirements, evidence_types, sensitive)
select b.id, s.r, s.c, b.categories[s.c],
  (array['annual','midyear','q1','weekly','monthly'])[s.r]::public.timeline,
  s.title,
  null,
  case when s.sensitive then 'Lives are changed one man at a time. Record counts and anonymous feedback only.' else null end,
  case s.code when 'n' then 'counter' when 'w' then 'weekly' when 'm' then 'monthly' else 'checklist' end::public.goal_kind,
  case s.code when 'n' then s.n else null end,
  case s.code when 'n' then s.noun else null end,
  case s.r when 1 then date '2027-12-31' when 2 then date '2027-06-30' when 3 then date '2027-03-31' else null end,
  case
    when s.code in ('w') then 'Log each week the activity happens. Target: 48 of 52 weeks.'
    when s.code in ('m') then 'Log each month the activity happens. Target: 10 of 12 months.'
    when s.code = 'n' then 'Add amounts as they happen, with a short note.'
    else 'Complete every milestone and upload evidence.'
  end,
  case when s.sensitive then array['count','anonymous feedback'] else array['photo','video','document'] end,
  s.sensitive
from seed_goals s
join public.groups g on g.short_name = s.grp
join public.boards b on b.group_id = g.id;

-- milestones
insert into public.goal_milestones (goal_id, label, position)
select gl.id, s.noun || ' ' || i, i
from seed_goals s
join public.groups g on g.short_name = s.grp
join public.boards b on b.group_id = g.id
join public.goals gl on gl.board_id = b.id and gl."row" = s.r and gl.col = s.c
cross join lateral generate_series(1, s.n::int) i
where s.code = 'c';

insert into public.goal_milestones (goal_id, label, position)
select gl.id, step.label, step.pos
from seed_goals s
join public.groups g on g.short_name = s.grp
join public.boards b on b.group_id = g.id
join public.goals gl on gl.board_id = b.id and gl."row" = s.r and gl.col = s.c
cross join (values ('Plan approved', 1), ('Work completed', 2), ('Evidence uploaded', 3)) step(label, pos)
where s.code = 's';

drop table seed_goals;

-- ------------------------------------------------------------------ badges
insert into public.badges (code, name, description, icon, scope, manual) values
  ('first_strike', 'First Strike', 'First bingo of the year', '🎯', 'group', false),
  ('iron_sharpens_iron', 'Iron Sharpens Iron', 'Helped another group''s approved event', '⚔️', 'group', false),
  ('innovation_award', 'Innovation Award', 'Granted by leadership for a fresh idea', '💡', 'group', true),
  ('kingdom_impact', 'Kingdom Impact', 'Every Impact goal completed', '👑', 'group', false),
  ('consistency_champion', 'Consistency Champion', 'All recurring squares on pace', '🔥', 'group', false),
  ('blackout_champion', 'Blackout Champion', 'All 22 goals completed', '🏆', 'group', false),
  ('first_step', 'First Step', 'First contribution logged', '👣', 'individual', false),
  ('stepped_up', 'Stepped Up', 'Volunteered for a goal', '🙋', 'individual', false),
  ('faithful_servant', 'Faithful Servant', '15+ contributions', '🛡️', 'individual', false),
  ('shepherd', 'Shepherd', 'Leads a group', '🧭', 'individual', false);

-- =================================================================== SAMPLE DATA
-- Sample users (password: Marksmen-Sample-2027!). The auth trigger creates profiles.
create temporary table sample_users (email text, full_name text, role public.app_role, grp text, is_leader boolean);
insert into sample_users values
  ('admin@sample.marksmen.test', 'Sample Admin (GovernMen)', 'admin', 'GovernMen', true),
  ('tech@sample.marksmen.test', 'Sample Tech Admin', 'tech', null, false),
  ('media.leader@sample.marksmen.test', 'Sample Media Leader', 'leader', 'Media', true),
  ('media.member@sample.marksmen.test', 'Sample Media Member', 'member', 'Media', false),
  ('media.member2@sample.marksmen.test', 'Sample Media Member 2', 'member', 'Media', false),
  ('food.leader@sample.marksmen.test', 'Sample Food Leader', 'leader', 'Food', true),
  ('food.member@sample.marksmen.test', 'Sample Food Member', 'member', 'Food', false),
  ('evangelism.leader@sample.marksmen.test', 'Sample Evangelism Leader', 'leader', 'Evangelism', true),
  ('evangelism.member@sample.marksmen.test', 'Sample Evangelism Member', 'member', 'Evangelism', false),
  ('grounds.leader@sample.marksmen.test', 'Sample Grounds Leader', 'leader', 'Grounds', true),
  ('grounds.member@sample.marksmen.test', 'Sample Grounds Member', 'member', 'Grounds', false),
  ('finance.leader@sample.marksmen.test', 'Sample Finance Leader', 'leader', 'Finance', true),
  ('finance.member@sample.marksmen.test', 'Sample Finance Member', 'member', 'Finance', false);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', su.email,
  extensions.crypt('Marksmen-Sample-2027!', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', su.full_name, 'is_sample', true), now(), now(), '', '', '', ''
from sample_users su;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u join sample_users su on su.email = u.email;

update public.profiles p set role = su.role, skills = case su.role
    when 'leader' then array['Leadership','Planning'] when 'member' then array['Serving'] else '{}' end
from sample_users su where p.email = su.email;

insert into public.group_memberships (profile_id, group_id, is_leader)
select p.id, g.id, su.is_leader
from sample_users su join public.profiles p on p.email = su.email join public.groups g on g.short_name = su.grp;

drop table sample_users;

-- ------------------------------------------------------------------ sample progress (as of 2027-05-15)
-- helper to look up a goal by group short name + cell
create or replace function pg_temp.goal_at(grp text, r int, c int) returns uuid language sql as $$
  select gl.id from public.goals gl join public.boards b on b.id = gl.board_id join public.groups g on g.id = b.group_id
  where g.short_name = grp and gl."row" = r and gl.col = c
$$;
create or replace function pg_temp.pid(mail text) returns uuid language sql as $$
  select id from public.profiles where email = mail
$$;

-- Media: all four Q1 goals approved → row 3 bingo (with the free space at 3,5).
update public.goal_milestones m set done = true, done_by = pg_temp.pid('media.leader@sample.marksmen.test'), done_at = '2027-03-20'
where m.goal_id in (pg_temp.goal_at('Media',3,1), pg_temp.goal_at('Media',3,2), pg_temp.goal_at('Media',3,3), pg_temp.goal_at('Media',3,4),
                    pg_temp.goal_at('Food',3,1), pg_temp.goal_at('Food',3,2), pg_temp.goal_at('GovernMen',3,1), pg_temp.goal_at('GovernMen',3,2),
                    pg_temp.goal_at('Evangelism',3,1));
update public.goals set status = 'approved', submitted_at = '2027-03-25', submitted_by = pg_temp.pid('media.leader@sample.marksmen.test'),
  approved_at = '2027-03-28', approved_by = pg_temp.pid('admin@sample.marksmen.test')
where id in (pg_temp.goal_at('Media',3,1), pg_temp.goal_at('Media',3,2), pg_temp.goal_at('Media',3,3), pg_temp.goal_at('Media',3,4),
             pg_temp.goal_at('Food',3,1), pg_temp.goal_at('Food',3,2), pg_temp.goal_at('GovernMen',3,1), pg_temp.goal_at('GovernMen',3,2));
insert into public.goal_reviews (goal_id, reviewer_id, decision, note, "at")
select id, pg_temp.pid('admin@sample.marksmen.test'), 'approved', 'Great work, brothers.', '2027-03-28' from public.goals where status = 'approved';

-- Evangelism (3,1) submitted for review; Media (1,2) partly done; Media (2,2) returned
update public.goals set status = 'submitted', submitted_at = '2027-05-10', submitted_by = pg_temp.pid('evangelism.leader@sample.marksmen.test')
where id = pg_temp.goal_at('Evangelism',3,1);
update public.goal_milestones set done = true, done_by = pg_temp.pid('media.member@sample.marksmen.test'), done_at = '2027-04-10'
where goal_id = pg_temp.goal_at('Media',1,2) and position <= 2;
update public.goal_milestones set done = true, done_by = pg_temp.pid('media.member2@sample.marksmen.test'), done_at = '2027-04-02'
where goal_id = pg_temp.goal_at('Media',2,2);
update public.goals set status = 'returned' where id = pg_temp.goal_at('Media',2,2);
insert into public.goal_reviews (goal_id, reviewer_id, decision, note, "at") values
  (pg_temp.goal_at('Media',2,2), pg_temp.pid('admin@sample.marksmen.test'), 'returned', 'Please upload the final logo files as evidence.', '2027-04-20');
update public.goals set assignee_type = 'member', assignee_profile_id = pg_temp.pid('media.member@sample.marksmen.test')
where id = pg_temp.goal_at('Media',1,2);
insert into public.goal_volunteers (goal_id, profile_id) values
  (pg_temp.goal_at('Media',1,4), pg_temp.pid('media.member2@sample.marksmen.test'));

-- Counters
insert into public.goal_counter_entries (goal_id, amount, note, "by", "at") values
  (pg_temp.goal_at('Food',1,4), 120, 'Easter fellowship meal', pg_temp.pid('food.member@sample.marksmen.test'), '2027-04-05'),
  (pg_temp.goal_at('Food',1,4), 85, 'Mother''s Day brunch', pg_temp.pid('food.leader@sample.marksmen.test'), '2027-05-09'),
  (pg_temp.goal_at('Food',1,5), 640, 'Fish fry fundraiser', pg_temp.pid('food.leader@sample.marksmen.test'), '2027-04-24'),
  (pg_temp.goal_at('Media',1,5), 9, 'Spring campaign replies', pg_temp.pid('media.member@sample.marksmen.test'), '2027-04-30'),
  (pg_temp.goal_at('Evangelism',1,4), 14, 'Newcomers connected (count only)', pg_temp.pid('evangelism.member@sample.marksmen.test'), '2027-05-01');

-- Weekly logs (19 weeks elapsed by May 15 → expected 17.5 → need ≥ 17 to be on pace)
insert into public.goal_period_logs (goal_id, period, logged_by, logged_at, attendance)
select pg_temp.goal_at(x.grp, 4, x.col), w, pg_temp.pid(x.who), make_date(2027,1,1) + (w * 7), 6
from (values ('Media',1,'media.leader@sample.marksmen.test',19), ('Media',2,'media.member@sample.marksmen.test',18),
             ('Media',3,'media.member2@sample.marksmen.test',12), ('Food',1,'food.leader@sample.marksmen.test',18),
             ('Food',3,'food.member@sample.marksmen.test',17), ('GovernMen',1,'admin@sample.marksmen.test',19),
             ('Evangelism',1,'evangelism.leader@sample.marksmen.test',15), ('Grounds',1,'grounds.leader@sample.marksmen.test',8))
  as x(grp, col, who, upto)
cross join lateral generate_series(1, x.upto) w;

-- Monthly logs (4 months elapsed → expected 3.33 → need ≥ 3)
insert into public.goal_period_logs (goal_id, period, logged_by, logged_at)
select pg_temp.goal_at(x.grp, 5, x.col), m, pg_temp.pid(x.who), make_date(2027, m, 28)
from (values ('Media',1,'media.leader@sample.marksmen.test',4), ('Media',2,'media.member@sample.marksmen.test',3),
             ('Food',1,'food.leader@sample.marksmen.test',4), ('GovernMen',1,'admin@sample.marksmen.test',4),
             ('Evangelism',1,'evangelism.leader@sample.marksmen.test',2))
  as x(grp, col, who, upto)
cross join lateral generate_series(1, x.upto) m;

-- Comments
insert into public.comments (goal_id, author_id, body, "at") values
  (pg_temp.goal_at('Media',1,2), pg_temp.pid('media.member@sample.marksmen.test'), 'Commercial 2 is filmed. Editing this week.', '2027-04-10'),
  (pg_temp.goal_at('Media',1,2), pg_temp.pid('media.leader@sample.marksmen.test'), 'Iron sharpens iron. Proud of you, brother.', '2027-04-11');

-- Weekly reports (weeks 1..19 with gaps)
insert into public.weekly_reports (group_id, year_id, week, submitted_by, attendance, wins, needs_help, "at")
select g.id, y.id, w, pg_temp.pid(x.who), 5 + (w % 4), 'Kept the huddle going strong.',
  case when w = 18 and x.grp = 'Food' then 'Need two more servers for the Memorial Day cookout.' else null end,
  make_date(2027,1,1) + (w * 7)
from (values ('Media','media.leader@sample.marksmen.test',19), ('Food','food.leader@sample.marksmen.test',18),
             ('Evangelism','evangelism.leader@sample.marksmen.test',14), ('Grounds','grounds.leader@sample.marksmen.test',6),
             ('GovernMen','admin@sample.marksmen.test',19)) as x(grp, who, upto)
join public.groups g on g.short_name = x.grp
cross join public.years y
cross join lateral generate_series(1, x.upto) w
where y.year = 2027 and (w % 5 <> 0 or x.grp in ('Media', 'GovernMen'));

-- Events
insert into public.events (group_id, year_id, name, description, purpose, "date", "time", audience, est_attendance, budget,
  funding_plan, volunteers_needed, materials, marketing_needs, status, proposed_by)
select g.id, y.id, e.name, e.descr, e.purpose, e.d, e.t, 'Men of The Ark and guests', e.att, e.budget,
  'Group fundraising', e.vol, null, e.mkt, e.status::public.event_status, pg_temp.pid(e.who)
from (values
  ('Evangelism','Community Block Party','Food, games and prayer for our neighbors.','Reach new families',date '2027-06-12','11:00 AM',150,400.00,10,'Flyers and social posts','approved','evangelism.leader@sample.marksmen.test'),
  ('Food','Memorial Day Cookout','Brotherhood cookout after service.','Fellowship',date '2027-05-31','1:00 PM',80,250.00,6,'Bulletin announcement','proposed','food.leader@sample.marksmen.test'),
  ('Grounds','Fall Planting Day','Plant mums at the entrance.','Beautification',date '2027-09-18','9:00 AM',20,120.00,8,null,'suggested','grounds.member@sample.marksmen.test')
) as e(grp, name, descr, purpose, d, t, att, budget, vol, mkt, status, who)
join public.groups g on g.short_name = e.grp cross join public.years y where y.year = 2027;

insert into public.event_help_requests (event_id, group_id, what)
select e.id, g.id, x.what from public.events e
join (values ('Community Block Party','Media','Promotion and photos'), ('Community Block Party','Food','Refreshments')) x(ev, grp, what) on x.ev = e.name
join public.groups g on g.short_name = x.grp;

-- Finances
insert into public.finance_entries (group_id, year_id, type, amount, description, "date", status, created_by, approved_by, approved_at)
select g.id, y.id, f.t::public.finance_type, f.amt, f.descr, f.d, f.st::public.finance_status, pg_temp.pid(f.who),
  case when f.st = 'approved' then pg_temp.pid('admin@sample.marksmen.test') end,
  case when f.st = 'approved' then f.d::timestamptz end
from (values
  ('Food','income',640.00,'Fish fry fundraiser',date '2027-04-24','approved','food.leader@sample.marksmen.test'),
  ('Food','expense',212.50,'Fish fry supplies',date '2027-04-22','approved','food.leader@sample.marksmen.test'),
  ('Food','expense',95.00,'Cookout charcoal & plates',date '2027-05-12','pending','food.leader@sample.marksmen.test'),
  ('Media','income',300.00,'Commercial sponsorship',date '2027-03-02','approved','media.leader@sample.marksmen.test'),
  ('Media','expense',149.99,'Microphone kit',date '2027-03-10','approved','media.leader@sample.marksmen.test'),
  ('Grounds','expense',86.40,'Mulch and soil',date '2027-04-03','pending','grounds.leader@sample.marksmen.test')
) as f(grp, t, amt, descr, d, st, who)
join public.groups g on g.short_name = f.grp cross join public.years y where y.year = 2027;

insert into public.announcements (title, body, pinned, author_id, published_at) values
  ('Welcome to Marksmen HQ', 'This is SAMPLE data so you can explore. Leadership: clear it from Admin Settings before launch.', true,
   pg_temp.pid('admin@sample.marksmen.test'), '2027-01-02'),
  ('Men''s Breakfast — Saturday', 'Food & Fellowship is cooking. Bring a brother.', false, pg_temp.pid('admin@sample.marksmen.test'), '2027-05-10');

insert into public.badge_awards (badge_id, year_id, group_id, note, awarded_by)
select b.id, y.id, g.id, 'Sample award: fresh short-form ad format', pg_temp.pid('admin@sample.marksmen.test')
from public.badges b, public.years y, public.groups g
where b.code = 'innovation_award' and y.year = 2027 and g.short_name = 'Media';

-- ------------------------------------------------------------------ access codes
-- One Admin code, one Technical Admin code, and a Leader + Member code per group.
-- The codes are RANDOM: read them in Admin Settings → Access codes. Nothing here is a secret.
select public.ensure_access_codes();

-- Sample people sign in with the code for their role and their exact sample name,
-- e.g. the Media Member code + "Sample Media Member".
update public.profiles p set access_code_id = c.id
from public.access_codes c
where p.is_sample and c.role = p.role and (
  p.role in ('admin', 'tech')
  or c.group_id = (select m.group_id from public.group_memberships m where m.profile_id = p.id limit 1)
);

-- The audit trail should start clean after seeding.
truncate public.audit_log;
delete from public.notifications;

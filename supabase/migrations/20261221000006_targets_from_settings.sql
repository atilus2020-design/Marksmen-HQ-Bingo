-- The weekly/monthly target shown on a goal now comes from the year's settings
-- (Admin → Years & thresholds), so remove the fixed "Target: N of 52 weeks." text
-- that the seed wrote into each recurring goal's completion requirements.
update public.goals
   set completion_requirements = nullif(btrim(regexp_replace(completion_requirements,
         '\s*Target:\s*\d+\s+of\s+(52 weeks|12 months)\.?', '', 'g')), '')
 where kind in ('weekly', 'monthly')
   and completion_requirements ~ 'Target:\s*\d+\s+of\s+(52 weeks|12 months)';

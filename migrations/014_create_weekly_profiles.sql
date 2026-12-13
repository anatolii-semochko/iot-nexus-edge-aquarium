-- weeklyProfile ("Week Profiles" tab, AGENTS_TO_DO.md 2026-09-12
-- Seasons/profile-hierarchy spec) - the first of three new levels
-- above dailyProfile (dailyCurve/lightProfile/dailyProfile already
-- exist as power_curves/light_templates/light_programs). A reusable
-- template, not tied to any one real calendar week - "Стандартний
-- тиждень" can be referenced by many monthlyProfile/yearlyProfile
-- periods, same reusable-by-id relationship dailyProfile/lightProfile
-- already have to their own parents.
--
-- `periods` is NOT a variable-length periods table like light_programs'
-- own (start/end minute-of-day) - it is always EXACTLY 7 fixed slots,
-- one per real weekday, in `monday`..`sunday` array order. Slots are
-- never added/removed/reordered (the user's own spec - "не видаляються
-- і не додаються"); Monday is always array index 0. The UI's own
-- "swap" action (user's own clarification, 2026-09-12 Q&A - "зміна
-- темплейтів між днями... як в Programs") swaps which `dailyProfileId`
-- sits in two ADJACENT slots, never the `weekday` labels themselves -
-- `weekday` is redundant with array position but kept explicit in each
-- element for defensive clarity (a slot's identity survives even if
-- something iterates the array out of order).
--
-- `dailyProfileId` - references `light_programs(id)`, nullable (an
-- unassigned day is a valid state, same "empty period is real" reasoning
-- migrations/009_create_light_programs.sql's own header comment gives
-- for periods with no lightProfileId). No FK constraint on the
-- jsonb-embedded id, same as every other profile-reference column in
-- this project (light_programs.periods[].lightProfileId,
-- light_templates.channel_spectrum's own index-not-FK precedent) -
-- referential integrity enforced at the route layer instead.
CREATE TABLE IF NOT EXISTS weekly_profiles (
  id serial PRIMARY KEY,
  name text UNIQUE NOT NULL,
  description text,
  periods jsonb NOT NULL DEFAULT '[]'::jsonb,
  max_watts real,
  plant_wh real,
  total_wh real,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed: one default row, all 7 days pointing at whichever light_programs
-- row is currently seeded first (same "Default" name/row every other
-- first-ever seed in this project points at) - guarded by "table is
-- empty", same convention as light_templates/power_curves/light_programs'
-- own first seeds.
INSERT INTO weekly_profiles (name, periods)
  SELECT
    'Default',
    (SELECT jsonb_agg(jsonb_build_object('weekday', weekday, 'dailyProfileId', (SELECT id FROM light_programs ORDER BY id LIMIT 1)) ORDER BY ord)
     FROM unnest(ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday']) WITH ORDINALITY AS w(weekday, ord))
  WHERE NOT EXISTS (SELECT 1 FROM weekly_profiles);

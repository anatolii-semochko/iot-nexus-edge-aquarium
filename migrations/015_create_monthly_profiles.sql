-- monthlyProfile ("Month Profiles" tab, AGENTS_TO_DO.md 2026-09-12
-- Seasons/profile-hierarchy spec) - second of three new levels above
-- dailyProfile. Same reusable-template relationship as weeklyProfile
-- (migrations/014_create_weekly_profiles.sql) - a "Стандартний місяць"
-- can be referenced by many yearlyProfile periods, for any real
-- calendar month.
--
-- `periods` is a VARIABLE-length periods table, the same start/next-
-- start-is-end shape light_programs' own `periods` already uses
-- (migrations/009_create_light_programs.sql's own header comment) -
-- NOT a fixed 31-row grid. `startDay` is an ABSTRACT 1-31 slot number
-- of a repeating monthly template, not tied to any one real month/year
-- - the same monthlyProfile row can be used for February and July
-- alike; slots beyond a given real month's own day count (e.g. day 30
-- in February) simply never fire that month, no error. `type` picks
-- which lower level a period resolves to - `dailyProfile` or
-- `weeklyProfile` (a period can span multiple days by referencing a
-- weeklyProfile, same as a light_programs period spans multiple
-- minutes) - `templateId` is that type's own row id. No FK on the
-- jsonb-embedded type+id pair, same as every other profile-reference
-- column in this project - enforced at the route layer.
CREATE TABLE IF NOT EXISTS monthly_profiles (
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

-- Seed: one default row, a single period starting at day 1 covering
-- the whole month, referencing whichever light_programs row is
-- currently seeded first - same "one period spans everything, no
-- profile assigned beyond the default reference" shape
-- light_programs' own seed uses.
INSERT INTO monthly_profiles (name, periods)
  SELECT
    'Default',
    jsonb_build_array(jsonb_build_object(
      'startDay', 1,
      'type', 'dailyProfile',
      'templateId', (SELECT id FROM light_programs ORDER BY id LIMIT 1)
    ))
  WHERE NOT EXISTS (SELECT 1 FROM monthly_profiles);

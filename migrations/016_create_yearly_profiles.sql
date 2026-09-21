-- yearlyProfile ("Year Profiles" tab, AGENTS_TO_DO.md 2026-09-12
-- Seasons/profile-hierarchy spec) - top of the profile hierarchy, and
-- the only level with REAL calendar anchoring (`startMonth`/`startDay`
-- are genuine mm/dd calendar values, not an abstract repeating slot
-- number like monthlyProfile's own `startDay` -
-- migrations/015_create_monthly_profiles.sql's header comment) - this
-- is the level that answers "what's active today", so it has to know
-- real dates. Leap years need no special handling here: period
-- membership is decided by ordinary mm/dd range comparison against
-- today's real date, so February 29th falls inside whichever period's
-- real date range it belongs to in a given year - no separate 365-vs-
-- 366 day-count concept to maintain (2026-09-12 Q&A, resolving the
-- original spec's own "365, можу помилятися" note).
--
-- `periods` - same variable-length periods shape as
-- monthly_profiles.periods, `type` extended with one more level -
-- `dailyProfile` | `weeklyProfile` | `monthlyProfile` (quarterlyProfile
-- was dropped from the hierarchy entirely - 2026-09-12 decision, see
-- AGENTS_TO_DO.md for the reasoning: a "season" of 2-4 months is
-- already expressible as consecutive monthlyProfile/weeklyProfile
-- periods here directly, without a dedicated fourth level). No FK on
-- the jsonb-embedded type+id pair, same as every other profile-
-- reference column in this project.
CREATE TABLE IF NOT EXISTS yearly_profiles (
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

-- Seed: one default row, a single period starting January 1st covering
-- the whole year, referencing whichever light_programs row is
-- currently seeded first - same "one period spans everything" shape
-- every other profile level's own first seed uses.
INSERT INTO yearly_profiles (name, periods)
  SELECT
    'Default',
    jsonb_build_array(jsonb_build_object(
      'startMonth', 1,
      'startDay', 1,
      'type', 'dailyProfile',
      'templateId', (SELECT id FROM light_programs ORDER BY id LIMIT 1)
    ))
  WHERE NOT EXISTS (SELECT 1 FROM yearly_profiles);

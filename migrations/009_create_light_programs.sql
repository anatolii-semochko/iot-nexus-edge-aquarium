-- Light Programs ("Редактор програм", AGENTS_TO_DO.md 2026-09-01 Light
-- Program Editor roadmap step 5) - the third and top-level entity of
-- the three-layer editor (Light Profile = spectrum ratios, Power Curve
-- = the day's total-power shape, Program = which Light Profile is
-- active during which stretch of the day, riding on ONE chosen Power
-- Curve). This table is the CRUD/data-model half of step 5 only - the
-- period-table UI (start/template/end/order/remove, the "Add Period"
-- edge-case logic) is step 6, not built yet; step 7 is the program's
-- own daily color/brightness diagram.
--
-- `power_curve_id` - the one Power Curve this program rides on ("на
-- одному Часово-Рівневому темплеті", the user's own spec). ON DELETE
-- RESTRICT, not CASCADE - matches the route-layer delete-protection
-- this migration's own comment on power_curves/light_templates below
-- describes; a Power Curve referenced by any program must not vanish
-- out from under it. Nullable at the DB level only so a program can, in
-- principle, exist before a curve is chosen in the UI - the route layer
-- is expected to require it in practice.
--
-- `periods` - jsonb array of `{start, end, lightProfileId}`, minute-of-
-- day like power_curves' own points (0-1439/1440). NOT stored as
-- separate rows/its own table - same "one process instance's own
-- staged config" reasoning `process.config.mainChannels` already uses
-- elsewhere in this project, and periods have no independent identity
-- outside their own program. `lightProfileId` is NULLABLE - "Періоди
-- можуть бути порожніми: період є, темплейту немає, канали - 0" (the
-- user's own Q&A) - an empty period is a real, valid state, not an
-- error. No FK constraint on the jsonb-embedded id (Postgres can't FK
-- into a jsonb array) - referential integrity for periods is enforced
-- at the route layer (reject an unknown light_templates id on
-- save) instead, same as channel_spectrum's own "index has no FK to
-- mainChannels" precedent (migrations/004_create_light_templates.sql's
-- own header comment).
--
-- `is_active` - "вибираємо активний на даний момент" (the user's own
-- Q&A) - exactly one Program can be active at a time, same partial-
-- unique-index pattern light_templates' own `is_default` already uses.
-- Which Program is active is what plugins/aquarium-light-control/
-- process.ts's own AUTO mode will eventually read from (not wired up
-- yet - AUTO still just holds every channel at 0, per that file's own
-- Scope note) - this migration only creates the data model, the
-- runtime integration is a separate, later step.
CREATE TABLE IF NOT EXISTS light_programs (
  id serial PRIMARY KEY,
  name text UNIQUE NOT NULL,
  power_curve_id integer REFERENCES power_curves(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT false,
  periods jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS light_programs_is_active_unique_index
  ON light_programs (is_active) WHERE is_active = true;

-- Seed: one active Program, its one period spanning the whole day with
-- no Light Profile assigned ("Є мінімум один період, який не
-- видаляється і займає всю добу" - the user's own Q&A), riding on
-- whichever Power Curve seeded first (migrations/008's own "Default").
-- Guarded by "table is empty", same reasoning as light_templates'/
-- power_curves' own seed guards.
INSERT INTO light_programs (name, power_curve_id, is_active, periods)
  SELECT
    'Default',
    (SELECT id FROM power_curves ORDER BY id LIMIT 1),
    true,
    '[{"start":0,"end":1440,"lightProfileId":null}]'::jsonb
  WHERE NOT EXISTS (SELECT 1 FROM light_programs);

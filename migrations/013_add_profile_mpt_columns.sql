-- Max/Plant/Total (MPT) columns on the three existing profile-level
-- tables (AGENTS_TO_DO.md 2026-09-12, "Seasons"/profile-hierarchy spec -
-- "Значення Max, Plant, Total (MPT) додаємо до кожного з цих
-- профайлів. Розраховуємо і зберігаємо під час редагування. Надалі
-- вони є базою для розрахунку MPT для профайлів ієрархією вище").
--
-- Stored, not computed live on every read, because the upcoming
-- weekly/monthly/yearly profile levels (migrations/014-016) need to
-- read their own children's MPT cheaply to compute their own - walking
-- the full tree down to raw dailyCurve/lightProfile data on every read
-- of a yearly profile (up to 366 day-references) would be wasteful
-- when the children's own MPT rarely changes between reads.
--
-- Nullable, populated by the route layer on every create/update (not
-- backfilled here) - same "nullable now, filled going forward" idiom
-- `description` already used (migrations/011_add_entity_descriptions.sql).
-- Existing rows read as NULL until their next save; the UI treats NULL
-- as "not yet computed" (same as it already treats a missing
-- description).
--
-- Not every column is meaningful on every table. Max is a Watts peak;
-- Plant/Total are Wh/day energy (matching the Control tab's own
-- "Max...W" / "Plant...Wh" / "Total...Wh" columns, spec item 8):
-- - `power_curves` (dailyCurve) has no channel/spectrum awareness of
--   its own - `plant_wh` stays NULL there (Plant energy only becomes
--   meaningful once a curve is paired with a spectrum-bearing profile,
--   i.e. inside a light_programs row).
-- - `light_templates` (lightProfile) is constant all day, not a curve -
--   `total_wh` there is simply `max_watts * 24` at save time, not an
--   integral over a shape.
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS max_watts real;
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS plant_wh real;
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS total_wh real;

ALTER TABLE light_templates ADD COLUMN IF NOT EXISTS max_watts real;
ALTER TABLE light_templates ADD COLUMN IF NOT EXISTS plant_wh real;
ALTER TABLE light_templates ADD COLUMN IF NOT EXISTS total_wh real;

ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS max_watts real;
ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS plant_wh real;
ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS total_wh real;

-- "Max Total Wh" - the largest WHDAY (Control tab's Total/Day dial)
-- a given profile can absorb via uniform scaling before any main
-- channel would clip past its own `maxPowerWatts` ceiling and distort
-- the profile's relative spectrum (AGENTS_TO_DO.md 2026-09-19 request,
-- item 5: "не можемо піднімати наш total більше [...] без втрати
-- спектру").
--
-- Same storage idiom as migration 013 (max_watts/plant_wh/total_wh):
-- nullable, computed and cascaded by mpt.ts's own `recalcAndCascade`
-- on every create/update, not backfilled here - existing rows read as
-- NULL (rendered as "-") until their next save.
--
-- A bare `power_curves` row has no per-channel spectrum, so its own
-- headroom is computed against the process's aggregate channel-max
-- ceiling instead of a per-channel one (mpt.ts's own
-- `computeDailyCurveMpt`) - a different calculation, same column.
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS max_total_wh real;
ALTER TABLE light_templates ADD COLUMN IF NOT EXISTS max_total_wh real;
ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS max_total_wh real;
ALTER TABLE weekly_profiles ADD COLUMN IF NOT EXISTS max_total_wh real;
ALTER TABLE monthly_profiles ADD COLUMN IF NOT EXISTS max_total_wh real;
ALTER TABLE yearly_profiles ADD COLUMN IF NOT EXISTS max_total_wh real;

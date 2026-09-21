-- Plant-only counterparts to `max_watts`/`max_total_wh` (migrations
-- 013/018) - AGENTS_TO_DO.md 2026-09-19 ("Total" already split into
-- common/plant on Wh; "Max"/"Max Total" never did, so a Plant-heavy
-- setup could only see its own overall peak/ceiling, never the
-- Plant-specific one).
--
-- Same storage idiom as every MPT column before it: nullable,
-- computed and cascaded by mpt.ts's own `recalcAndCascade` on every
-- create/update, not backfilled here.
--
-- `plant_max_watts`: peak instantaneous Watts drawn by Plant-flagged
-- channels alone (mirrors `max_watts`, which is the peak across every
-- enabled channel/the curve's own declared ceiling).
-- `plant_max_total_wh`: the Plant-only Wh/day that results from
-- applying the SAME uniform scale-headroom factor `max_total_wh`
-- already uses to `plant_wh` instead of `total_wh` - WHDAY is one
-- single global dial, there is no separate "Plant-only" scale factor,
-- so this is not an independently-computed ceiling, just that same
-- factor applied to the Plant-only native energy.
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS plant_max_watts real;
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS plant_max_total_wh real;

ALTER TABLE light_templates ADD COLUMN IF NOT EXISTS plant_max_watts real;
ALTER TABLE light_templates ADD COLUMN IF NOT EXISTS plant_max_total_wh real;

ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS plant_max_watts real;
ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS plant_max_total_wh real;

ALTER TABLE weekly_profiles ADD COLUMN IF NOT EXISTS plant_max_watts real;
ALTER TABLE weekly_profiles ADD COLUMN IF NOT EXISTS plant_max_total_wh real;

ALTER TABLE monthly_profiles ADD COLUMN IF NOT EXISTS plant_max_watts real;
ALTER TABLE monthly_profiles ADD COLUMN IF NOT EXISTS plant_max_total_wh real;

ALTER TABLE yearly_profiles ADD COLUMN IF NOT EXISTS plant_max_watts real;
ALTER TABLE yearly_profiles ADD COLUMN IF NOT EXISTS plant_max_total_wh real;

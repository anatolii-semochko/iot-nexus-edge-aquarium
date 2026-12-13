-- Proactive conflict detection (AGENTS_TO_DO.md 2026-09-20, "жива
-- валідація періоду" + cascade) - `has_conflict`/`conflict_periods`
-- flag whether any of a template's own PERIODS would clip a channel
-- against the curve's own power (dailyProfile, computed directly), or
-- reference a child that already has a conflict of its own (weekly/
-- monthly/yearly, propagated). `dailyCurve`/`lightProfile` have no
-- periods of their own, so never get these columns - only ever a
-- period's *reference*, which never itself conflicts (see mpt.ts's
-- own `CONFLICT_CAPABLE`).
--
-- Same storage idiom as every MPT column before it: computed and
-- cascaded by mpt.ts's own `recalcAndCascade` on every create/update,
-- not backfilled here - existing rows read as `false`/`[]` until their
-- next save, same "nullable/stale until next save" pattern already
-- established for max_watts/plant_wh/total_wh etc.
ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS has_conflict boolean NOT NULL DEFAULT false;
ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS conflict_periods jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE weekly_profiles ADD COLUMN IF NOT EXISTS has_conflict boolean NOT NULL DEFAULT false;
ALTER TABLE weekly_profiles ADD COLUMN IF NOT EXISTS conflict_periods jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE monthly_profiles ADD COLUMN IF NOT EXISTS has_conflict boolean NOT NULL DEFAULT false;
ALTER TABLE monthly_profiles ADD COLUMN IF NOT EXISTS conflict_periods jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE yearly_profiles ADD COLUMN IF NOT EXISTS has_conflict boolean NOT NULL DEFAULT false;
ALTER TABLE yearly_profiles ADD COLUMN IF NOT EXISTS conflict_periods jsonb NOT NULL DEFAULT '[]'::jsonb;

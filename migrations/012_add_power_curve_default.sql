-- Power Curves gain an `is_default` concept after all, reversing
-- migrations/008_create_power_curves.sql's own note that this would
-- live only at the Program level - direct user instruction
-- (AGENTS_TO_DO.md 2026-09-06, "Додай такий самй чекбокс до таблиці
-- Power Curves"). Same partial-unique-index pattern as
-- light_templates.is_default (migrations/004_create_light_templates.sql).
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS power_curves_is_default_unique_index
  ON power_curves (is_default) WHERE is_default = true;

-- Existing rows (any DB migrated from before this column existed) get
-- exactly one default, same "must always have exactly one" invariant
-- light_templates already guarantees - picks the lowest id
-- deterministically rather than leaving every row false.
UPDATE power_curves SET is_default = true
  WHERE id = (SELECT id FROM power_curves ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM power_curves WHERE is_default = true);

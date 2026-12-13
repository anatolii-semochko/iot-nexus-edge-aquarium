-- Descriptions for the three Light Program Editor entities (Light
-- Profiles / Power Curves / Programs) - AGENTS_TO_DO.md 2026-09-04, the
-- table-with-expandable-rows redesign round. Free-text, nullable - a
-- short human note shown truncated in the list row and in full (a
-- two-row textarea) in the entity's own edit form, purely descriptive,
-- no meaning to the process itself (same role `icon` already has on
-- `light_templates`, migrations/007's own header comment).
ALTER TABLE light_templates ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS description text;

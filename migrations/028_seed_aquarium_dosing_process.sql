-- Nutrient Dosing process of the seeded aquarium (AGENTS_TO_DO.md
-- 2026-10-09) - settings default to plugins/aquarium/dosingConfig.ts.
-- One per Nutrient Dosing node (nexus-edge AGENTS.md section 87).
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Planted Tank Dosing', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent',
  'aquarium-nutrient-dosing', ARRAY[]::text[], n.id, '{}'::jsonb
FROM nodes n
WHERE n.seed_key = 'aquarium-nutrient-dosing-01'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-nutrient-dosing' AND p.node_id = n.id);

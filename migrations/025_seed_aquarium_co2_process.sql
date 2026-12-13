-- CO2 Control process of the seeded aquarium (AGENTS_TO_DO.md
-- 2026-10-09) - settings default to plugins/aquarium/co2Config.ts.
-- One per CO2 Control node (nexus-edge AGENTS.md section 87).
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Planted Tank CO2', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent',
  'aquarium-co2-control', ARRAY[]::text[], n.id, '{}'::jsonb
FROM nodes n
WHERE n.seed_key = 'aquarium-co2-control-01'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-co2-control' AND p.node_id = n.id);

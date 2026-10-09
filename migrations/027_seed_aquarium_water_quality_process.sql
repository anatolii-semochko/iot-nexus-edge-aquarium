-- Water Quality process of the seeded aquarium (AGENTS_TO_DO.md
-- 2026-10-09) - zone limits default to plugins/aquarium/wqConfig.ts.
-- One per Water Quality node (nexus-edge AGENTS.md section 87).
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Planted Tank Water Quality', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent',
  'aquarium-water-quality', ARRAY[]::text[], n.id, '{}'::jsonb
FROM nodes n
WHERE n.seed_key = 'aquarium-water-quality-01'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-water-quality' AND p.node_id = n.id);

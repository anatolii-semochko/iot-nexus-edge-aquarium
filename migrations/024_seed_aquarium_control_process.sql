-- Aquarium Control process of the seeded "Planted Tank" (AGENTS_TO_DO.md
-- 2026-10-09) - the base module's control loop; its config also carries
-- the aquarium's Equipment (the user's own numbers) and Biology (empty =
-- simulation defaults, T8). Everything else falls back to
-- plugins/aquarium/control.ts DEFAULT_CONTROL_CONFIG. One per aquarium,
-- guarded by node (nexus-edge AGENTS.md section 87).
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT
  'Planted Tank Control',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'permanent',
  'aquarium-control',
  ARRAY[]::text[],
  n.id,
  jsonb_build_object(
    'equipment', jsonb_build_object(
      'volumeL', 450, 'surfaceLengthCm', 150, 'surfaceWidthCm', 60, 'heaterWatts', 200,
      'pumpMaxLph', 2400, 'co2StorageL', 100, 'co2FullBar', 30, 'co2MinBar', 2,
      'cartridgeL', 2000, 'bottleMl', 2000),
    'biology', '{}'::jsonb,
    'optionalFilter', jsonb_build_object('present', true, 'name', 'Sand Filter', 'inLine', false)
  )
FROM nodes n
WHERE n.seed_key = 'aquarium-control-01'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);

-- The light process predates per-node process links: its node lived only
-- in config.lightNodeId. Link it by processes.node_id too, so an
-- aquarium's topology finds its light process by node id like any other
-- module's (plugins/aquarium/context.ts).
UPDATE processes
SET node_id = (config->>'lightNodeId')::int
WHERE kind = 'aquarium-light-control' AND node_id IS NULL AND config ? 'lightNodeId';

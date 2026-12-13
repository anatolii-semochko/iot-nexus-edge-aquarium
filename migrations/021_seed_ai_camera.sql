-- AI Analyzing Camera instance (AGENTS_TO_DO.md 2026-09-24/26) - node type
-- `ai-camera`, device types `image-caster`/`result-receiver` and the
-- `ai-analyzer` process kind are nexus-edge core's own Library; this
-- project owns one real instance: node `ai-camera-01`, its two devices,
-- one AI Analyzer process. EdgeX side: extra-res/devices/ai-camera-devices.yaml.
--
-- The node starts `simulated = true` (hardware still being built) - its
-- devices resolve to the `-sim` virtual twins, fed from the Devices page's
-- Media tab. No heartbeat thresholds: the camera works intermittently,
-- being offline is its normal state (nexus AGENTS.md section 79/80 plan).
--
-- Idempotent on every migrate-extra re-run, same conventions as
-- 002_seed_weather_node.sql (seed_key / edgex_device_name ON CONFLICT,
-- WHERE NOT EXISTS for the process).

INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated)
VALUES ('ai-camera', 'ai-camera-01', 'ai-camera-01', 'mqtt', '{"node": "ai-camera-01"}'::jsonb, true)
ON CONFLICT (seed_key) DO NOTHING;

INSERT INTO devices (type, name, node_id, backend, edgex_device_name, edgex_device_name_simulated, capabilities)
VALUES
  ('image-caster', 'ai-camera-01-image-caster',
    (SELECT id FROM nodes WHERE seed_key = 'ai-camera-01'),
    'physical', 'ai-camera-01-image-caster', 'ai-camera-01-image-caster-sim',
    '{"edgexResource": "Image", "readOnly": true, "media": true}'::jsonb),
  ('result-receiver', 'ai-camera-01-result-receiver',
    (SELECT id FROM nodes WHERE seed_key = 'ai-camera-01'),
    'physical', 'ai-camera-01-result-receiver', 'ai-camera-01-result-receiver-sim',
    '{"edgexResource": "Result"}'::jsonb)
ON CONFLICT (edgex_device_name) DO NOTHING;

INSERT INTO process_groups (name) VALUES ('System') ON CONFLICT (name) DO NOTHING;

INSERT INTO processes (name, group_id, type, kind, actions, device_id, config)
SELECT
  'AI Analyzer',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'permanent',
  'ai-analyzer',
  ARRAY[]::text[],
  NULL,
  jsonb_build_object(
    'imageDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'ai-camera-01-image-caster'),
    'resultDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'ai-camera-01-result-receiver'),
    'targets', '[]'::jsonb,
    'nextTargetId', 1
  )
WHERE NOT EXISTS (SELECT 1 FROM processes WHERE kind = 'ai-analyzer');

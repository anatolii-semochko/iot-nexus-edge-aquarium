-- Second aquarium (AGENTS_TO_DO.md 2026-10-11): "Simple Tank" - the same
-- base module as the Planted Tank, simplified: no Nutrient Dosing, Water
-- Quality or CO2 Control node attached, and no UV sterilizer on its
-- Aquarium Control node. Virtual and simulated like the first; its own
-- control and simulation processes. Generated together with
-- extra-res/devices/aquarium-control-02-devices.yaml (from 022's
-- aquarium-control rows) - keep the two in sync.
--
-- Fleet rules (nexus-edge AGENTS.md section 87): a second instance of the
-- same node type - every name that must be unique carries its seed key
-- (`aquarium-control-02`, EdgeX names `<seed_key>-<role>`); processes are
-- guarded by their node. Idempotent: ON CONFLICT on seed_key /
-- edgex_device_name, NOT EXISTS per node for the processes.

INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Simple Tank', 'aquarium-control-02', 'can', '{"bus": "can2"}'::jsonb, true,
    '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;

INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
VALUES
  ('heartbeat', 'Heartbeat', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-heartbeat',
    '{"edgexResource": "Heartbeat", "readOnly": true, "role": "heartbeat"}'::jsonb),
  ('temperature', 'Water temperature', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-water-temperature',
    '{"edgexResource": "Temperature", "readOnly": true, "role": "water-temperature", "step": 0.1, "min": -10, "max": 50}'::jsonb),
  ('temperature', 'Room temperature', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-room-temperature',
    '{"edgexResource": "Temperature", "readOnly": true, "role": "room-temperature", "step": 0.1, "min": -10, "max": 50}'::jsonb),
  ('water-flow', 'Circulation flow', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-circulation-flow',
    '{"edgexResource": "FlowRate", "readOnly": true, "role": "circulation-flow", "step": 10, "min": 0, "max": 5000}'::jsonb),
  ('pump-power', 'Circulation pump', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-circulation-pump',
    '{"edgexResource": "Power", "readOnly": false, "role": "circulation-pump", "step": 1, "min": 0, "max": 100}'::jsonb),
  ('relay', 'Heater', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-heater',
    '{"edgexResource": "Relay", "readOnly": false, "role": "heater"}'::jsonb),
  ('relay', 'Aeration', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-aeration',
    '{"edgexResource": "Relay", "readOnly": false, "role": "aeration"}'::jsonb),
  ('level-switch', 'Level high (overflow)', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-level-high',
    '{"edgexResource": "Level", "readOnly": true, "role": "level-high"}'::jsonb),
  ('level-switch', 'Level low', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-level-low',
    '{"edgexResource": "Level", "readOnly": true, "role": "level-low"}'::jsonb),
  ('volume-counter', 'Fresh water counter', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-fresh-water-counter',
    '{"edgexResource": "Volume", "readOnly": true, "role": "fresh-water-counter", "step": 1, "min": 0}'::jsonb),
  ('gauge-pressure', 'Fresh water pressure', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-fresh-water-pressure',
    '{"edgexResource": "Pressure", "readOnly": true, "role": "fresh-water-pressure", "step": 0.1, "min": 0, "max": 60}'::jsonb),
  ('timed-output', 'Fresh water valve', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-fresh-water-valve',
    '{"edgexResource": "WindowMs", "readOnly": false, "role": "fresh-water-valve", "step": 1000, "min": 0, "max": 600000}'::jsonb),
  ('active-buzzer', 'Buzzer', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-buzzer',
    '{"edgexResource": "Buzzer", "readOnly": false, "role": "buzzer"}'::jsonb)
ON CONFLICT (edgex_device_name) DO NOTHING;

-- Its control process: a smaller tank (120 L) with a smaller pump and
-- heater; no extra filter. Everything else falls back to
-- plugins/aquarium/controlConfig.ts.
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT
  'Simple Tank Control',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'permanent',
  'aquarium-control',
  ARRAY[]::text[],
  n.id,
  jsonb_build_object(
    'equipment', jsonb_build_object(
      'volumeL', 120, 'surfaceLengthCm', 80, 'surfaceWidthCm', 35, 'waterDepthCm', 40, 'heaterWatts', 100,
      'pumpMaxLph', 800, 'pumpWatts', 15, 'aeratorWatts', 3),
    'pump', jsonb_build_object('targetFlowLph', 500, 'calibrationMinutes', 3, 'calibrationLagSeconds', 4),
    'biology', jsonb_build_object('plantsPercent', 30, 'fishSmall', 12, 'fishMedium', 0, 'fishLarge', 0, 'biofilterL', 2),
    'optionalFilter', jsonb_build_object('present', false, 'name', '', 'inLine', false)
  )
FROM nodes n
WHERE n.seed_key = 'aquarium-control-02'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);

-- Its simulation process (plays its virtual node).
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT
  'Simple Tank Simulation',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'simulation',
  'aquarium-simulation',
  ARRAY['ON', 'OFF'],
  n.id,
  jsonb_build_object('params', '{}'::jsonb, 'faults', '{}'::jsonb, 'publishIntervalSeconds', 5)
FROM nodes n
WHERE n.seed_key = 'aquarium-control-02'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);

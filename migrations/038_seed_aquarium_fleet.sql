-- The test fleet (AGENTS_TO_DO.md 2026-10-16, stage E): aquariums 03..10 -
-- one configuration each, from a bare base node to the full kit, to run
-- the optional-equipment logic through. Virtual and simulated, like the
-- Planted Tank (01, the full kit with the light) and the Simple Tank (02).
-- Generated together with extra-res/devices/aquarium-NN-devices.yaml (keep
-- in sync): the devices are cloned from the Planted Tank's seed rows
-- (migrations/022, 035) by role, the EdgeX names carry the new seed key
-- (nexus-edge AGENTS.md section 87). Idempotent: ON CONFLICT on seed_key /
-- edgex_device_name, NOT EXISTS per node for the processes.

-- 03 Bare Tank: the base node alone - no devices, no filter, no pump
INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Bare Tank', 'aquarium-control-03', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-03'), d.backend,
  replace(d.edgex_device_name, 'aquarium-control-01-', 'aquarium-control-03-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01')
  AND d.capabilities->>'role' IN ('heartbeat')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Bare Tank Control', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-control', ARRAY[]::text[], n.id,
  '{"equipment": {"volumeL": 60, "surfaceLengthCm": 60, "surfaceWidthCm": 30, "waterDepthCm": 35, "circulationPump": false}, "filters": [], "optionalFilter": {"present": true, "inLine": false}}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-03'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Bare Tank Simulation', (SELECT id FROM process_groups WHERE name = 'System'), 'simulation', 'aquarium-simulation', ARRAY['ON', 'OFF'], n.id,
  '{"params": {}, "faults": {}, "publishIntervalSeconds": 5}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-03'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);

-- 04 Betta Bowl: one device: an internal filter
INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Betta Bowl', 'aquarium-control-04', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-04'), d.backend,
  replace(d.edgex_device_name, 'aquarium-control-01-', 'aquarium-control-04-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'internal-filter-1')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Betta Bowl Control', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-control', ARRAY[]::text[], n.id,
  '{"equipment": {"volumeL": 20, "surfaceLengthCm": 40, "surfaceWidthCm": 25, "waterDepthCm": 25, "circulationPump": false}, "filters": [{"type": "internal", "name": "Sponge filter", "volumeL": 0.3, "efficiency": "low", "optional": false}], "optionalFilter": {"present": true, "inLine": false}}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-04'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Betta Bowl Simulation', (SELECT id FROM process_groups WHERE name = 'System'), 'simulation', 'aquarium-simulation', ARRAY['ON', 'OFF'], n.id,
  '{"params": {}, "faults": {}, "publishIntervalSeconds": 5}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-04'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);

-- 05 Shrimp Cube: one device: an air compressor (an air-driven sponge - no filter of its own)
INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Shrimp Cube', 'aquarium-control-05', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-05'), d.backend,
  replace(d.edgex_device_name, 'aquarium-control-01-', 'aquarium-control-05-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'aeration')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Shrimp Cube Control', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-control', ARRAY[]::text[], n.id,
  '{"equipment": {"volumeL": 30, "surfaceLengthCm": 30, "surfaceWidthCm": 30, "waterDepthCm": 30, "circulationPump": false, "aeratorWatts": 2}, "filters": [], "optionalFilter": {"present": true, "inLine": false}}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-05'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Shrimp Cube Simulation', (SELECT id FROM process_groups WHERE name = 'System'), 'simulation', 'aquarium-simulation', ARRAY['ON', 'OFF'], n.id,
  '{"params": {}, "faults": {}, "publishIntervalSeconds": 5}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-05'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);

-- 06 Nano Planted: several devices, no pump: heater, temperatures, level switches, an internal filter
INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Nano Planted', 'aquarium-control-06', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-06'), d.backend,
  replace(d.edgex_device_name, 'aquarium-control-01-', 'aquarium-control-06-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'water-temperature', 'room-temperature', 'heater', 'level-high', 'level-low', 'internal-filter-1', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Nano Planted Control', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-control', ARRAY[]::text[], n.id,
  '{"equipment": {"volumeL": 45, "surfaceLengthCm": 45, "surfaceWidthCm": 30, "waterDepthCm": 30, "circulationPump": false, "heaterWatts": 50}, "filters": [{"type": "internal", "name": "Hang-on filter", "volumeL": 0.8, "efficiency": "middle", "optional": false}], "optionalFilter": {"present": true, "inLine": false}}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-06'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Nano Planted Simulation', (SELECT id FROM process_groups WHERE name = 'System'), 'simulation', 'aquarium-simulation', ARRAY['ON', 'OFF'], n.id,
  '{"params": {}, "faults": {}, "publishIntervalSeconds": 5}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-06'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);

-- 07 Community Tank: the base node's whole set, a canister bio-filter, no modules
INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Community Tank', 'aquarium-control-07', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-07'), d.backend,
  replace(d.edgex_device_name, 'aquarium-control-01-', 'aquarium-control-07-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'water-temperature', 'room-temperature', 'circulation-flow', 'circulation-pump', 'heater', 'aeration', 'uv', 'level-high', 'level-low', 'fresh-water-counter', 'fresh-water-pressure', 'fresh-water-valve', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Community Tank Control', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-control', ARRAY[]::text[], n.id,
  '{"equipment": {"volumeL": 240, "surfaceLengthCm": 120, "surfaceWidthCm": 45, "waterDepthCm": 45, "pumpMaxLph": 1600, "pumpWatts": 35, "heaterWatts": 250}, "filters": [{"type": "external", "name": "Canister", "volumeL": 6, "efficiency": "middle", "optional": false}], "optionalFilter": {"present": true, "inLine": false}, "pump": {"targetFlowLph": 1000, "calibrationMinutes": 3, "calibrationLagSeconds": 4}}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-07'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Community Tank Simulation', (SELECT id FROM process_groups WHERE name = 'System'), 'simulation', 'aquarium-simulation', ARRAY['ON', 'OFF'], n.id,
  '{"params": {}, "faults": {}, "publishIntervalSeconds": 5}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-07'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);

-- 08 Low-tech Planted: no pump: heater, two internal filters + a CO2 module on a liquid cylinder
INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Low-tech Planted', 'aquarium-control-08', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb),
  ('aquarium-co2-control', 'Low-tech Planted CO2', 'aquarium-co2-control-08', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;
UPDATE nodes SET parent_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-08')
  WHERE seed_key IN ('aquarium-co2-control-08') AND parent_id IS NULL;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-08'), d.backend,
  replace(d.edgex_device_name, 'aquarium-control-01-', 'aquarium-control-08-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'water-temperature', 'room-temperature', 'heater', 'internal-filter-1', 'internal-filter-2', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-co2-control-08'), d.backend,
  replace(d.edgex_device_name, 'aquarium-co2-control-01-', 'aquarium-co2-control-08-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-co2-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'ph', 'ph-temperature', 'cylinder-pressure', 'bubble-counter', 'co2-valve', 'led-ok', 'led-warning', 'led-alarm', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Low-tech Planted Control', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-control', ARRAY[]::text[], n.id,
  '{"equipment": {"volumeL": 90, "surfaceLengthCm": 80, "surfaceWidthCm": 35, "waterDepthCm": 35, "circulationPump": false, "heaterWatts": 100, "co2StorageType": "liquid", "co2StorageL": 3.4, "co2FillKg": 2, "co2BubbleMg": 2, "co2FullBar": 80, "co2MinBar": 10}, "filters": [{"type": "internal", "name": "Internal left", "volumeL": 1, "efficiency": "middle", "optional": false}, {"type": "internal", "name": "Internal right", "volumeL": 1, "efficiency": "middle", "optional": false}], "optionalFilter": {"present": true, "inLine": false}}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-08'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Low-tech Planted Simulation', (SELECT id FROM process_groups WHERE name = 'System'), 'simulation', 'aquarium-simulation', ARRAY['ON', 'OFF'], n.id,
  '{"params": {}, "faults": {}, "publishIntervalSeconds": 5}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-08'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Low-tech Planted CO2', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-co2-control', ARRAY[]::text[], n.id,
  '{}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-co2-control-08'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-co2-control' AND p.node_id = n.id);

-- 09 Discus Tank: the whole base, a bio-filter + an optional pack of two, water quality and dosing (no CO2)
INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Discus Tank', 'aquarium-control-09', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb),
  ('aquarium-water-quality', 'Discus Tank Water Quality', 'aquarium-water-quality-09', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb),
  ('aquarium-nutrient-dosing', 'Discus Tank Dosing', 'aquarium-nutrient-dosing-09', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;
UPDATE nodes SET parent_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-09')
  WHERE seed_key IN ('aquarium-water-quality-09', 'aquarium-nutrient-dosing-09') AND parent_id IS NULL;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-09'), d.backend,
  replace(d.edgex_device_name, 'aquarium-control-01-', 'aquarium-control-09-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'water-temperature', 'room-temperature', 'circulation-flow', 'circulation-pump', 'heater', 'aeration', 'uv', 'level-high', 'level-low', 'fresh-water-counter', 'fresh-water-pressure', 'fresh-water-valve', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-water-quality-09'), d.backend,
  replace(d.edgex_device_name, 'aquarium-water-quality-01-', 'aquarium-water-quality-09-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-water-quality-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'do-saturation', 'do-concentration', 'conductivity', 'nitrate', 'ammonium', 'led-ok', 'led-warning', 'led-alarm', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-nutrient-dosing-09'), d.backend,
  replace(d.edgex_device_name, 'aquarium-nutrient-dosing-01-', 'aquarium-nutrient-dosing-09-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-nutrient-dosing-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'bottle-1-level', 'bottle-2-level', 'bottle-3-level', 'bottle-4-level', 'bottle-5-level', 'pump-1', 'pump-2', 'pump-3', 'pump-4', 'pump-5', 'pump-1-current', 'pump-2-current', 'pump-3-current', 'pump-4-current', 'pump-5-current', 'led-ok', 'led-warning', 'led-alarm', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Discus Tank Control', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-control', ARRAY[]::text[], n.id,
  '{"equipment": {"volumeL": 350, "surfaceLengthCm": 150, "surfaceWidthCm": 55, "waterDepthCm": 50, "pumpMaxLph": 2400, "pumpWatts": 50, "heaterWatts": 300}, "filters": [{"type": "external", "name": "Canister", "volumeL": 10, "efficiency": "high", "optional": false}, {"type": "external", "name": "Sand filter", "volumeL": 4, "efficiency": "middle", "optional": true}, {"type": "external", "name": "Carbon reactor", "volumeL": 2, "efficiency": "low", "optional": true}], "optionalFilter": {"present": true, "inLine": false}, "pump": {"targetFlowLph": 1600, "calibrationMinutes": 3, "calibrationLagSeconds": 4}}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-09'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Discus Tank Simulation', (SELECT id FROM process_groups WHERE name = 'System'), 'simulation', 'aquarium-simulation', ARRAY['ON', 'OFF'], n.id,
  '{"params": {}, "faults": {}, "publishIntervalSeconds": 5}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-09'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Discus Tank Water Quality', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-water-quality', ARRAY[]::text[], n.id,
  '{}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-water-quality-09'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-water-quality' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Discus Tank Dosing', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-nutrient-dosing', ARRAY[]::text[], n.id,
  COALESCE((SELECT jsonb_build_object('channels', config->'channels') FROM processes WHERE kind = 'aquarium-nutrient-dosing' AND node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-nutrient-dosing-01')), '{}'::jsonb)
FROM nodes n WHERE n.seed_key = 'aquarium-nutrient-dosing-09'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-nutrient-dosing' AND p.node_id = n.id);

-- 10 Dutch Aquascape: the full kit without a light: the whole base, CO2 on a liquid cylinder, water quality, dosing
INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)
VALUES
  ('aquarium-control', 'Dutch Aquascape', 'aquarium-control-10', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb),
  ('aquarium-co2-control', 'Dutch Aquascape CO2', 'aquarium-co2-control-10', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb),
  ('aquarium-water-quality', 'Dutch Aquascape Water Quality', 'aquarium-water-quality-10', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb),
  ('aquarium-nutrient-dosing', 'Dutch Aquascape Dosing', 'aquarium-nutrient-dosing-10', 'can', '{"bus": "can2"}'::jsonb, true, '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;
UPDATE nodes SET parent_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-10')
  WHERE seed_key IN ('aquarium-co2-control-10', 'aquarium-water-quality-10', 'aquarium-nutrient-dosing-10') AND parent_id IS NULL;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-10'), d.backend,
  replace(d.edgex_device_name, 'aquarium-control-01-', 'aquarium-control-10-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'water-temperature', 'room-temperature', 'circulation-flow', 'circulation-pump', 'heater', 'aeration', 'uv', 'level-high', 'level-low', 'fresh-water-counter', 'fresh-water-pressure', 'fresh-water-valve', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-co2-control-10'), d.backend,
  replace(d.edgex_device_name, 'aquarium-co2-control-01-', 'aquarium-co2-control-10-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-co2-control-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'ph', 'ph-temperature', 'cylinder-pressure', 'bubble-counter', 'co2-valve', 'led-ok', 'led-warning', 'led-alarm', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-water-quality-10'), d.backend,
  replace(d.edgex_device_name, 'aquarium-water-quality-01-', 'aquarium-water-quality-10-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-water-quality-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'do-saturation', 'do-concentration', 'conductivity', 'nitrate', 'ammonium', 'led-ok', 'led-warning', 'led-alarm', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = 'aquarium-nutrient-dosing-10'), d.backend,
  replace(d.edgex_device_name, 'aquarium-nutrient-dosing-01-', 'aquarium-nutrient-dosing-10-'), d.capabilities
FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-nutrient-dosing-01')
  AND d.capabilities->>'role' IN ('heartbeat', 'bottle-1-level', 'bottle-2-level', 'bottle-3-level', 'bottle-4-level', 'bottle-5-level', 'pump-1', 'pump-2', 'pump-3', 'pump-4', 'pump-5', 'pump-1-current', 'pump-2-current', 'pump-3-current', 'pump-4-current', 'pump-5-current', 'led-ok', 'led-warning', 'led-alarm', 'buzzer')
ON CONFLICT (edgex_device_name) DO NOTHING;
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Dutch Aquascape Control', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-control', ARRAY[]::text[], n.id,
  '{"equipment": {"volumeL": 180, "surfaceLengthCm": 90, "surfaceWidthCm": 50, "waterDepthCm": 45, "pumpMaxLph": 1500, "pumpWatts": 30, "heaterWatts": 200, "co2StorageType": "liquid", "co2StorageL": 3.4, "co2FillKg": 2, "co2BubbleMg": 2, "co2FullBar": 80, "co2MinBar": 10}, "filters": [{"type": "external", "name": "Canister", "volumeL": 5, "efficiency": "high", "optional": false}], "optionalFilter": {"present": true, "inLine": false}, "pump": {"targetFlowLph": 1100, "calibrationMinutes": 3, "calibrationLagSeconds": 4}}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-10'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Dutch Aquascape Simulation', (SELECT id FROM process_groups WHERE name = 'System'), 'simulation', 'aquarium-simulation', ARRAY['ON', 'OFF'], n.id,
  '{"params": {}, "faults": {}, "publishIntervalSeconds": 5}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-control-10'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Dutch Aquascape CO2', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-co2-control', ARRAY[]::text[], n.id,
  '{}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-co2-control-10'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-co2-control' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Dutch Aquascape Water Quality', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-water-quality', ARRAY[]::text[], n.id,
  '{}'::jsonb
FROM nodes n WHERE n.seed_key = 'aquarium-water-quality-10'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-water-quality' AND p.node_id = n.id);
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT 'Dutch Aquascape Dosing', (SELECT id FROM process_groups WHERE name = 'System'), 'permanent', 'aquarium-nutrient-dosing', ARRAY[]::text[], n.id,
  COALESCE((SELECT jsonb_build_object('channels', config->'channels') FROM processes WHERE kind = 'aquarium-nutrient-dosing' AND node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-nutrient-dosing-01')), '{}'::jsonb)
FROM nodes n WHERE n.seed_key = 'aquarium-nutrient-dosing-10'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-nutrient-dosing' AND p.node_id = n.id);

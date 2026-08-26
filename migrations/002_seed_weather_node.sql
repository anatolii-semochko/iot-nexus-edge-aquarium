-- "weather-node" outdoor station (Node Weather Control.txt,
-- AGENTS_TO_DO.md 2026-08-23) - node type + device types (temperature/
-- humidity/pressure/light/light-level, "weather-node" node type) are
-- nexus-edge core's own Library (devices/); this project owns the real
-- instance: one node, 6 devices, one permanent process. All hardware-
-- backed devices stay `virtual` for now (components ordered, not yet in
-- hand) - same dev-first precedent 001_seed_control_node.sql's own
-- header comment documents; switch to `physical`/`transport: can` once
-- wired to a real bus. `bus_config` below (`can1`) is a provisional
-- placeholder for a dedicated CAN segment (see
-- devices/nodes/weather-node/docs/wiring.md's own "own segment vs.
-- shared bus" note, nexus-edge) - not wired to anything real yet either
-- way, since this node is still fully virtual.
--
-- Idempotent on every migrate-extra re-run, same convention as
-- 001_seed_control_node.sql: `nodes.seed_key` and
-- `devices.edgex_device_name` both have real UNIQUE constraints (ON
-- CONFLICT DO NOTHING), `processes` doesn't (WHERE NOT EXISTS instead).
-- Neither `devices.name` nor `nodes.name` is ever the ON CONFLICT
-- target - see 001_seed_control_node.sql's own header comment for why
-- (`nodes.seed_key`, nexus-edge core migration 1690000000053, is the
-- Node-level equivalent of `devices.edgex_device_name`).

UPDATE nodes SET seed_key = 'weather-node-01' WHERE type = 'weather-node' AND seed_key IS NULL;

INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, heartbeat_control)
VALUES (
  'weather-node', 'weather-node-01', 'weather-node-01', 'can', '{"bus": "can1"}'::jsonb,
  '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb
)
ON CONFLICT (seed_key) DO NOTHING;

INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
VALUES
  ('heartbeat', 'weather-node-heartbeat',
    (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
    'virtual', 'weather-node-heartbeat',
    '{"edgexResource": "Heartbeat", "readOnly": true}'::jsonb),
  ('temperature', 'weather-node-temperature',
    (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
    'virtual', 'weather-node-temperature',
    '{"edgexResource": "Temperature", "readOnly": true, "step": 0.5, "min": -40, "max": 60}'::jsonb),
  ('humidity', 'weather-node-humidity',
    (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
    'virtual', 'weather-node-humidity',
    '{"edgexResource": "Humidity", "readOnly": true, "step": 1, "min": 0, "max": 100}'::jsonb),
  ('pressure', 'weather-node-pressure',
    (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
    'virtual', 'weather-node-pressure',
    '{"edgexResource": "Pressure", "readOnly": true, "step": 1}'::jsonb),
  ('light', 'weather-node-light',
    (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
    'virtual', 'weather-node-light',
    '{"edgexResource": "Light", "readOnly": true, "step": 50, "min": 0, "max": 4095}'::jsonb)
ON CONFLICT (edgex_device_name) DO NOTHING;

-- `light-level` deliberately has NO `edgex_device_name` at all (NULL) -
-- see that device type's own docs (nexus-edge core,
-- devices/standalone/sensor/light-level/) for why: it has no EdgeX/
-- hardware backend, ever, by design - written directly by the
-- weather-control process via PUT /devices/:id/reading instead. Kept
-- out of the multi-row INSERT above and guarded with WHERE NOT EXISTS
-- instead: `edgex_device_name`'s UNIQUE constraint can't deduplicate a
-- NULL against another NULL (`ON CONFLICT (edgex_device_name) DO
-- NOTHING` would never actually trigger for this row), which would
-- insert a fresh duplicate on every migrate-extra re-run otherwise.
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT 'light-level', 'weather-node-light-level',
  (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
  'virtual', NULL,
  '{"readOnly": true}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM devices
  WHERE node_id = (SELECT id FROM nodes WHERE seed_key = 'weather-node-01') AND type = 'light-level'
);

INSERT INTO process_groups (name) VALUES ('System') ON CONFLICT (name) DO NOTHING;

-- Default zone boundaries - an even split across the raw light Device's
-- 0-4095 range (weather-node/firmware/src/light_sensor.cpp's
-- analogReadResolution(12)), same defaults apps/ui/src/views/processes/
-- lightLevels.js's own defaultZones() computes - retune once real
-- day/night readings exist, via the process's own Settings popup
-- (WeatherZonesSection.jsx).
INSERT INTO processes (name, group_id, type, kind, actions, device_id, config)
SELECT
  'Weather Node',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'permanent',
  'weather-control',
  ARRAY[]::text[],
  NULL,
  jsonb_build_object(
    'nodeId', (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
    'heartbeatDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'weather-node-heartbeat'),
    'temperatureDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'weather-node-temperature'),
    'humidityDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'weather-node-humidity'),
    'pressureDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'weather-node-pressure'),
    'lightDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'weather-node-light'),
    'lightLevelDeviceId', (SELECT id FROM devices WHERE node_id = (SELECT id FROM nodes WHERE seed_key = 'weather-node-01') AND type = 'light-level'),
    'zones', jsonb_build_array(
      jsonb_build_object('key', 'dark', 'color', '#212529'),
      jsonb_build_object('key', 'dusk', 'color', '#495057', 'min', 683),
      jsonb_build_object('key', 'overcast', 'color', '#868e96', 'min', 1365),
      jsonb_build_object('key', 'medium', 'color', '#adb5bd', 'min', 2048),
      jsonb_build_object('key', 'sunny', 'color', '#ffca2c', 'min', 2730),
      jsonb_build_object('key', 'very-sunny', 'color', '#fd7e14', 'min', 3413)
    )
  )
WHERE NOT EXISTS (SELECT 1 FROM processes WHERE kind = 'weather-control');

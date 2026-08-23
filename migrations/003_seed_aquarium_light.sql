-- Aquarium lighting (Node Aquarium Light.txt / Node Aquarium Light
-- Control Panel.txt, AGENTS_TO_DO.md 2026-08-23) - node types + device
-- types (light-power-target/light-power-actual/light-dimmer/display/
-- event-counter, "aquarium-light-control"/"aquarium-light-control-panel"
-- node types) are nexus-edge core's own Library (devices/); this
-- project owns the real instance: two nodes (21 + 6 = 27 devices), one
-- shared permanent process. All `backend: virtual` for now (components
-- not yet ordered) - same dev-first precedent every other node this
-- session followed.
--
-- Idempotent on every migrate-extra re-run, same convention as
-- 001_seed_control_node.sql / 002_seed_weather_node.sql: `nodes.seed_key`
-- and `devices.edgex_device_name` both have real UNIQUE constraints
-- (ON CONFLICT DO NOTHING), `processes` doesn't (WHERE NOT EXISTS
-- instead). Neither `devices.name` nor `nodes.name` is ever the ON
-- CONFLICT target - see 001_seed_control_node.sql's own header comment
-- for why (`nodes.seed_key`, nexus-edge core migration 1690000000053,
-- is the Node-level equivalent of `devices.edgex_device_name`).

UPDATE nodes SET seed_key = 'aquarium-light-control-01'
  WHERE type = 'aquarium-light-control' AND seed_key IS NULL;
UPDATE nodes SET seed_key = 'aquarium-light-control-panel-01'
  WHERE type = 'aquarium-light-control-panel' AND seed_key IS NULL;

INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, heartbeat_control)
VALUES
  ('aquarium-light-control', 'aquarium-light-control-01', 'aquarium-light-control-01', 'can', '{"bus": "can2"}'::jsonb,
    '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb),
  ('aquarium-light-control-panel', 'aquarium-light-control-panel-01', 'aquarium-light-control-panel-01', 'can', '{"bus": "can2"}'::jsonb,
    '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb)
ON CONFLICT (seed_key) DO NOTHING;

-- Main channels (8x target + 8x actual) - names/colors match the
-- spec's own suggested channel list (Plant 1/2, Cold/Warm White,
-- Red/Green/Blue, Spare). step/min/max on the target devices reuse the
-- same "personal step" mechanism AGENTS.md section 67 already built for
-- weather-node's own devices (DevicesList.jsx's simulated-value editor).
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
VALUES
  ('heartbeat', 'aquarium-light-heartbeat',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-heartbeat',
    '{"edgexResource": "Heartbeat", "readOnly": true}'::jsonb),

  ('light-power-target', 'aquarium-light-main-0-target',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-0-target',
    '{"edgexResource": "PowerTarget", "readOnly": false, "step": 0.5, "min": 0, "max": 20}'::jsonb),
  ('light-power-target', 'aquarium-light-main-1-target',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-1-target',
    '{"edgexResource": "PowerTarget", "readOnly": false, "step": 0.5, "min": 0, "max": 20}'::jsonb),
  ('light-power-target', 'aquarium-light-main-2-target',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-2-target',
    '{"edgexResource": "PowerTarget", "readOnly": false, "step": 0.5, "min": 0, "max": 20}'::jsonb),
  ('light-power-target', 'aquarium-light-main-3-target',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-3-target',
    '{"edgexResource": "PowerTarget", "readOnly": false, "step": 0.5, "min": 0, "max": 20}'::jsonb),
  ('light-power-target', 'aquarium-light-main-4-target',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-4-target',
    '{"edgexResource": "PowerTarget", "readOnly": false, "step": 0.5, "min": 0, "max": 20}'::jsonb),
  ('light-power-target', 'aquarium-light-main-5-target',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-5-target',
    '{"edgexResource": "PowerTarget", "readOnly": false, "step": 0.5, "min": 0, "max": 20}'::jsonb),
  ('light-power-target', 'aquarium-light-main-6-target',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-6-target',
    '{"edgexResource": "PowerTarget", "readOnly": false, "step": 0.5, "min": 0, "max": 20}'::jsonb),
  ('light-power-target', 'aquarium-light-main-7-target',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-7-target',
    '{"edgexResource": "PowerTarget", "readOnly": false, "step": 0.5, "min": 0, "max": 20}'::jsonb),

  ('light-power-actual', 'aquarium-light-main-0-actual',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-0-actual',
    '{"edgexResource": "PowerActual", "readOnly": true}'::jsonb),
  ('light-power-actual', 'aquarium-light-main-1-actual',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-1-actual',
    '{"edgexResource": "PowerActual", "readOnly": true}'::jsonb),
  ('light-power-actual', 'aquarium-light-main-2-actual',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-2-actual',
    '{"edgexResource": "PowerActual", "readOnly": true}'::jsonb),
  ('light-power-actual', 'aquarium-light-main-3-actual',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-3-actual',
    '{"edgexResource": "PowerActual", "readOnly": true}'::jsonb),
  ('light-power-actual', 'aquarium-light-main-4-actual',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-4-actual',
    '{"edgexResource": "PowerActual", "readOnly": true}'::jsonb),
  ('light-power-actual', 'aquarium-light-main-5-actual',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-5-actual',
    '{"edgexResource": "PowerActual", "readOnly": true}'::jsonb),
  ('light-power-actual', 'aquarium-light-main-6-actual',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-6-actual',
    '{"edgexResource": "PowerActual", "readOnly": true}'::jsonb),
  ('light-power-actual', 'aquarium-light-main-7-actual',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-main-7-actual',
    '{"edgexResource": "PowerActual", "readOnly": true}'::jsonb),

  ('light-dimmer', 'aquarium-light-external-0',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-external-0',
    '{"edgexResource": "Level", "readOnly": false, "step": 5, "min": 0, "max": 100}'::jsonb),
  ('light-dimmer', 'aquarium-light-external-1',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-external-1',
    '{"edgexResource": "Level", "readOnly": false, "step": 5, "min": 0, "max": 100}'::jsonb),
  ('light-dimmer', 'aquarium-light-external-2',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-external-2',
    '{"edgexResource": "Level", "readOnly": false, "step": 5, "min": 0, "max": 100}'::jsonb),
  ('light-dimmer', 'aquarium-light-external-3',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'virtual', 'aquarium-light-external-3',
    '{"edgexResource": "Level", "readOnly": false, "step": 5, "min": 0, "max": 100}'::jsonb)
ON CONFLICT (edgex_device_name) DO NOTHING;

-- Panel node - display, buzzer, 3 event counters.
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
VALUES
  ('heartbeat', 'aquarium-light-panel-heartbeat',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-panel-01'),
    'virtual', 'aquarium-light-panel-heartbeat',
    '{"edgexResource": "Heartbeat", "readOnly": true}'::jsonb),
  ('display', 'aquarium-light-panel-display',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-panel-01'),
    'virtual', 'aquarium-light-panel-display',
    '{"edgexResource": "Text", "readOnly": false}'::jsonb),
  ('passive-buzzer', 'aquarium-light-panel-buzzer',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-panel-01'),
    'virtual', 'aquarium-light-panel-buzzer',
    '{"edgexResource": "Buzzer", "readOnly": false}'::jsonb),
  ('event-counter', 'aquarium-light-panel-button1-presses',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-panel-01'),
    'virtual', 'aquarium-light-panel-button1-presses',
    '{"edgexResource": "Count", "readOnly": true}'::jsonb),
  ('event-counter', 'aquarium-light-panel-button2-short',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-panel-01'),
    'virtual', 'aquarium-light-panel-button2-short',
    '{"edgexResource": "Count", "readOnly": true}'::jsonb),
  ('event-counter', 'aquarium-light-panel-button2-long',
    (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-panel-01'),
    'virtual', 'aquarium-light-panel-button2-long',
    '{"edgexResource": "Count", "readOnly": true}'::jsonb)
ON CONFLICT (edgex_device_name) DO NOTHING;

INSERT INTO process_groups (name) VALUES ('System') ON CONFLICT (name) DO NOTHING;

-- Channel names/colors match the spec's own suggested list (Node
-- Aquarium Light.txt item 1) - hex values are plausible LED colors, not
-- measured against real hardware. maxPowerWatts default (20W) is a
-- generic placeholder, same one firmware's own FIRMWARE_MAX_CHANNEL_
-- POWER_W (main.cpp) uses - retune both together once real LED
-- hardware is chosen.
INSERT INTO processes (name, group_id, type, kind, actions, device_id, config)
SELECT
  'Aquarium Light Control',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'permanent',
  'aquarium-light-control',
  ARRAY[]::text[],
  NULL,
  jsonb_build_object(
    'lightNodeId', (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
    'panelNodeId', (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-panel-01'),
    'lightHeartbeatDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-heartbeat'),
    'panelHeartbeatDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-panel-heartbeat'),
    'displayDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-panel-display'),
    'buzzerDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-panel-buzzer'),
    'button1CounterDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-panel-button1-presses'),
    'button2ShortCounterDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-panel-button2-short'),
    'button2LongCounterDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-panel-button2-long'),
    'messageGroupId', NULL,
    'siestaEnabled', false,
    'powerTolerancePercent', 5,
    'powerErrorGraceSeconds', 5,
    'powerCheckIntervalSeconds', 5,
    'buttonIdleTimeoutMinutes', 5,
    'mainChannels', jsonb_build_array(
      jsonb_build_object('name', 'Plant 1', 'color', '#7fd858', 'isPlant', true, 'maxPowerWatts', 20, 'enabled', true,
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-0-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-0-actual')),
      jsonb_build_object('name', 'Plant 2', 'color', '#4caf50', 'isPlant', true, 'maxPowerWatts', 20, 'enabled', true,
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-1-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-1-actual')),
      jsonb_build_object('name', 'Cold White', 'color', '#dceeff', 'isPlant', false, 'maxPowerWatts', 20, 'enabled', true,
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-2-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-2-actual')),
      jsonb_build_object('name', 'Warm White', 'color', '#ffe0b3', 'isPlant', false, 'maxPowerWatts', 20, 'enabled', true,
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-3-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-3-actual')),
      jsonb_build_object('name', 'Red', 'color', '#e55353', 'isPlant', false, 'maxPowerWatts', 20, 'enabled', true,
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-4-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-4-actual')),
      jsonb_build_object('name', 'Green', 'color', '#1b9e3e', 'isPlant', false, 'maxPowerWatts', 20, 'enabled', true,
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-5-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-5-actual')),
      jsonb_build_object('name', 'Blue', 'color', '#3b82f6', 'isPlant', false, 'maxPowerWatts', 20, 'enabled', true,
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-6-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-6-actual')),
      jsonb_build_object('name', 'Spare', 'color', '#adb5bd', 'isPlant', false, 'maxPowerWatts', 20, 'enabled', false,
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-7-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-7-actual'))
    ),
    'externalChannels', jsonb_build_array(
      jsonb_build_object('name', 'Red', 'color', '#e55353', 'warningReact', false, 'errorReact', true, 'enabled', true,
        'deviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-external-0')),
      jsonb_build_object('name', 'Green', 'color', '#1b9e3e', 'warningReact', false, 'errorReact', false, 'enabled', true,
        'deviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-external-1')),
      jsonb_build_object('name', 'Blue', 'color', '#3b82f6', 'warningReact', false, 'errorReact', false, 'enabled', true,
        'deviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-external-2')),
      jsonb_build_object('name', 'Spare', 'color', '#adb5bd', 'warningReact', true, 'errorReact', false, 'enabled', false,
        'deviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-external-3'))
    )
  )
WHERE NOT EXISTS (SELECT 1 FROM processes WHERE kind = 'aquarium-light-control');

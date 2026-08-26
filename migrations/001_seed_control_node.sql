-- "НОДА КОНТРОЛЮ" watchdog board (AGENTS_TO_DO.md, 2026-08-09) - node
-- type + device types (led/active-buzzer/button/temperature/humidity/
-- pulse/heartbeat, "control-node" node type) are nexus-edge core's own
-- Library (devices/); this project owns the real instance: one node,
-- 9 devices, one permanent process. `pulse`/`heartbeat` switched to
-- `physical` (2026-08-13, once the board and its WCMCU-230/VP230 CAN
-- transceiver were wired to a real bus and live-verified) - the other 7
-- devices stay `virtual` here, matching
-- extra-res/devices/control-node-devices.yaml's own current state.
-- NOTE: this `backend` column is purely informational/UI-facing (the
-- real EdgeX-side physical/virtual switch lives entirely in
-- device-service's own protocols.backend.mode, pushed live via
-- core-metadata's API - see nexus-edge's AGENTS.md section 50) - and
-- because this migration is idempotent via `ON CONFLICT DO NOTHING`,
-- editing this column here does NOT retroactively update an
-- already-seeded row; do that with a direct UPDATE against the live
-- DB, the same way section 50's CAN work did.
--
-- migrate-extra re-runs every *.sql file on every container start
-- (AGENTS_TO_DO.md, smart-house's own 004_seed_alarm_annunciator_process.sql
-- precedent) - every insert below is idempotent: `nodes.seed_key` and
-- `devices.edgex_device_name` both have real UNIQUE constraints (ON
-- CONFLICT DO NOTHING), `processes` doesn't (WHERE NOT EXISTS instead).
-- Neither `devices.name` nor `nodes.name` is ever the ON CONFLICT
-- target - both are user-renameable via the UI (`PATCH /devices/:id/
-- name`, `PATCH /nodes/:id/name`), so re-seeding after a rename would
-- silently insert a fresh duplicate instead of recognizing the existing
-- row (documented live: this exact bug hit `weather-node-01`/
-- `control-node-01` after both got renamed, AGENTS_TO_DO.md 2026-08-23 -
-- `nodes.seed_key` (nexus-edge core migration 1690000000053) is the
-- Node-level equivalent of `devices.edgex_device_name` - a nullable,
-- unique, UI-invisible anchor only this file's own `ON CONFLICT` ever
-- touches). The one-time `UPDATE ... WHERE seed_key IS NULL` below
-- backfills `seed_key` onto whatever's already the real, live
-- `control-node` row today (however it's currently named) so this
-- migration recognizes it correctly from here on.

-- heartbeat_control seeded directly (not left at the column's own empty
-- `{}` default) - same 3-tick-warning/10-tick-error defaults nexus-edge
-- core's own backfill migration (1690000000046) gave every pre-existing
-- node, so "Відмова ноди контролюється існуючим процесом Heartbeating
-- Control" (AGENTS_TO_DO.md, 2026-08-09) is actually live from the first
-- tick, not silently disabled pending a manual Settings UI step nobody
-- asked for. `stoppable: false` - only "Heartbeating control test"
-- (core) is meant to be pausable.
UPDATE nodes SET seed_key = 'control-node-01' WHERE type = 'control-node' AND seed_key IS NULL;

INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, heartbeat_control)
VALUES (
  'control-node', 'control-node-01', 'control-node-01', 'can', '{"bus": "can0"}'::jsonb,
  '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'::jsonb
)
ON CONFLICT (seed_key) DO NOTHING;

-- `capabilities.color` on the three LEDs (consumed by the new
-- LedControl/LedSimulator components, devices/standalone/indicator/
-- led/ui/) - the `led` device kind itself is still a generic single-
-- color Bool with no color field of its own; this is optional per-
-- instance data, defaulting to a neutral color when absent (existing
-- LED instances elsewhere, e.g. Alarm Annunciator's 16, are unaffected).
-- Hex values are CoreUI's own --cui-success/--cui-warning/--cui-danger
-- (apps/ui/node_modules/@coreui/coreui/dist/css/coreui.css), matching
-- this app's own light/dark palette rather than picking arbitrary ones.
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
VALUES
  ('led', 'control-node-led-green',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'virtual', 'control-node-led-green',
    '{"edgexResource": "Led", "color": "#1b9e3e"}'::jsonb),
  ('led', 'control-node-led-yellow',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'virtual', 'control-node-led-yellow',
    '{"edgexResource": "Led", "color": "#f9b115"}'::jsonb),
  ('led', 'control-node-led-red',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'virtual', 'control-node-led-red',
    '{"edgexResource": "Led", "color": "#e55353"}'::jsonb),
  -- 'passive-buzzer', not 'active-buzzer' (corrected 2026-08-14, nexus-edge
  -- AGENTS.md section 51/53) - firmware/src/buzzer.cpp genuinely drives
  -- this via tone()/noTone() (PWM), not a built-in oscillator, confirmed
  -- live when the tone()-every-loop() crackle bug was found and fixed.
  -- EdgeX profile/canId (NexusEdge-ActiveBuzzer, 0x304) deliberately
  -- unchanged - this is a NexusEdge-side taxonomy correction only.
  ('passive-buzzer', 'control-node-buzzer',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'virtual', 'control-node-buzzer',
    '{"edgexResource": "Buzzer"}'::jsonb),
  ('button', 'control-node-mute-button',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'virtual', 'control-node-mute-button',
    '{"edgexResource": "Button"}'::jsonb),
  ('temperature', 'control-node-temperature',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'virtual', 'control-node-temperature',
    '{"edgexResource": "Temperature", "readOnly": true}'::jsonb),
  ('humidity', 'control-node-humidity',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'virtual', 'control-node-humidity',
    '{"edgexResource": "Humidity", "readOnly": true}'::jsonb),
  ('pulse', 'control-node-pulse',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'physical', 'control-node-pulse',
    '{"edgexResource": "Pulse"}'::jsonb),
  ('heartbeat', 'control-node-heartbeat',
    (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'physical', 'control-node-heartbeat',
    '{"edgexResource": "Heartbeat", "readOnly": true}'::jsonb)
ON CONFLICT (edgex_device_name) DO NOTHING;

-- Partial physical network (AGENTS_TO_DO.md, 2026-08-09/10) - opt-in
-- simulated twins for two representative devices (one Bool, one
-- Float32), enough to live-verify the redirect mechanism itself without
-- needing every one of the 9 devices twinned. A plain UPDATE, not part
-- of the INSERT above - naturally idempotent on re-run, and keeps the
-- "which devices have a twin" decision independent of the base seed.
-- See extra-res/devices/control-node-devices.yaml's own comments on the
-- two `-sim` EdgeX entries this points at.
UPDATE devices SET edgex_device_name_simulated = 'control-node-led-green-sim'
  WHERE edgex_device_name = 'control-node-led-green';
UPDATE devices SET edgex_device_name_simulated = 'control-node-temperature-sim'
  WHERE edgex_device_name = 'control-node-temperature';

INSERT INTO process_groups (name) VALUES ('System') ON CONFLICT (name) DO NOTHING;

-- Threshold defaults are generous placeholders for an equipment
-- enclosure ambient reading, not measured/researched values - tune via
-- Processes -> Control Node's own settings panel once real sensor data
-- exists. `humidityDeviceId` is set (this project's own instance has
-- one) - a future DS18B20-only bring-up would leave it out/null instead
-- (controlNode.ts's plugin tolerates that).
INSERT INTO processes (name, group_id, type, kind, actions, device_id, config)
SELECT
  'Control Node',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'permanent',
  'control-node',
  ARRAY[]::text[],
  NULL,
  jsonb_build_object(
    'nodeId', (SELECT id FROM nodes WHERE seed_key = 'control-node-01'),
    'pulseDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-pulse'),
    'heartbeatDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-heartbeat'),
    'temperatureDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-temperature'),
    'humidityDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-humidity'),
    'envTempMin', 10, 'envTempMax', 40, 'envTempWarnMin', 15, 'envTempWarnMax', 35,
    'envHumidityMin', 10, 'envHumidityMax', 90, 'envHumidityWarnMin', 20, 'envHumidityWarnMax', 80
  )
WHERE NOT EXISTS (SELECT 1 FROM processes WHERE kind = 'control-node');

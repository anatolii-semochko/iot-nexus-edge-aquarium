-- Raspberry Control Node (2026-11-28, Raspberry Control Board prototype):
-- every reading of the board on the real CAN bus, the Pi's 5 V supply and the
-- fan (nexus-edge devices/nodes/control-node/docs/README.md, "CAN IDs").
-- Idempotent - migrate-extra reruns every file.
--
-- 1. The mirrors and the climate move from their virtual EdgeX devices to the
--    physical ones (extra-res/devices/control-node-devices.yaml, the
--    control-node-can-* entries; multi-resource profiles - hence the new
--    edgexResource names). Their simulated twins are dropped: those use the
--    old one-value profiles and resource names.
UPDATE devices SET backend = 'physical', edgex_device_name = 'control-node-can-led-green', edgex_device_name_simulated = NULL,
  capabilities = capabilities || '{"edgexResource": "LedGreen", "readOnly": true}'::jsonb
  WHERE edgex_device_name = 'control-node-led-green';
UPDATE devices SET backend = 'physical', edgex_device_name = 'control-node-can-led-yellow', edgex_device_name_simulated = NULL,
  capabilities = capabilities || '{"edgexResource": "LedYellow", "readOnly": true}'::jsonb
  WHERE edgex_device_name = 'control-node-led-yellow';
UPDATE devices SET backend = 'physical', edgex_device_name = 'control-node-can-led-red', edgex_device_name_simulated = NULL,
  capabilities = capabilities || '{"edgexResource": "LedRed", "readOnly": true}'::jsonb
  WHERE edgex_device_name = 'control-node-led-red';
UPDATE devices SET backend = 'physical', edgex_device_name = 'control-node-can-buzzer', edgex_device_name_simulated = NULL,
  capabilities = capabilities || '{"edgexResource": "Buzzer", "readOnly": true}'::jsonb
  WHERE edgex_device_name = 'control-node-buzzer';
UPDATE devices SET backend = 'physical', edgex_device_name = 'control-node-can-mute-button', edgex_device_name_simulated = NULL,
  capabilities = capabilities || '{"edgexResource": "Button", "readOnly": true}'::jsonb
  WHERE edgex_device_name = 'control-node-mute-button';
UPDATE devices SET backend = 'physical', edgex_device_name = 'control-node-can-temperature', edgex_device_name_simulated = NULL,
  capabilities = capabilities || '{"edgexResource": "Temperature", "readOnly": true}'::jsonb
  WHERE edgex_device_name = 'control-node-temperature';
UPDATE devices SET backend = 'physical', edgex_device_name = 'control-node-can-humidity', edgex_device_name_simulated = NULL,
  capabilities = capabilities || '{"edgexResource": "Humidity", "readOnly": true}'::jsonb
  WHERE edgex_device_name = 'control-node-humidity';

-- 2. The new devices: INA226 #1 (the Pi's 5 V rail) and the fan (command,
--    the duty the node applies, its failsafe flag).
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT v.type, v.name, n.id, 'physical', v.edgex, v.caps::jsonb
FROM (VALUES
  ('voltage', 'Supply 5 V', 'control-node-can-voltage', '{"edgexResource": "Voltage", "readOnly": true}'),
  ('current', 'Supply current', 'control-node-can-current', '{"edgexResource": "Current", "readOnly": true}'),
  ('power', 'Supply power', 'control-node-can-power', '{"edgexResource": "Power", "readOnly": true}'),
  ('fan', 'Fan', 'control-node-can-fan', '{"edgexResource": "FanSpeed", "min": 0, "max": 100, "step": 1, "unit": "%"}'),
  ('fan', 'Fan duty', 'control-node-can-fan-duty', '{"edgexResource": "FanDuty", "readOnly": true, "unit": "%"}'),
  ('led', 'Fan failsafe', 'control-node-can-fan-failsafe', '{"edgexResource": "FanFailsafe", "readOnly": true, "color": "#e55353"}')
) AS v(type, name, edgex, caps)
CROSS JOIN (SELECT id FROM nodes WHERE seed_key = 'control-node-01') AS n
ON CONFLICT (edgex_device_name) DO NOTHING;

-- 3. The process: its new devices and the defaults of the new settings - a
--    key already in the config (a person's value) wins.
UPDATE processes p SET config = jsonb_strip_nulls(jsonb_build_object(
    'voltageDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-voltage'),
    'currentDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-current'),
    'powerDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-power'),
    'fanDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-fan'),
    'fanDutyDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-fan-duty'),
    'fanFailsafeDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-fan-failsafe'),
    'ledGreenDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-led-green'),
    'ledYellowDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-led-yellow'),
    'ledRedDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-led-red'),
    'buzzerDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-buzzer'),
    'muteDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'control-node-can-mute-button')
  )) || '{
    "supplyVoltMin": 4.75, "supplyVoltWarnMin": 4.9, "supplyVoltWarnMax": 5.4, "supplyVoltMax": 5.5,
    "fanMode": "auto", "fanSource": "max", "fanManualPercent": 50, "fanHysteresisC": 3,
    "fanCurve": [{"t": 45, "p": 0}, {"t": 55, "p": 40}, {"t": 65, "p": 70}, {"t": 75, "p": 100}]
  }'::jsonb || p.config
  WHERE p.kind = 'control-node';

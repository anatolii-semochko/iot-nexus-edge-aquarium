-- The weather node's wind and rain sensors (2026-10-19 - the Energy Field
-- and Heating packages use them; the device types are nexus-edge Library
-- devices/standalone/sensor/{wind-speed,rain}). Virtual like the node's
-- other sensors (extra-res/devices/weather-node-devices.yaml); their ids
-- go into the weather-control process config, which shows them and - for a
-- simulated node with a forecast location - drives them from the forecast.
BEGIN;

INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
VALUES
  ('wind-speed', 'weather-node-wind-speed',
    (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
    'virtual', 'weather-node-wind-speed',
    '{"edgexResource": "WindSpeed", "readOnly": true, "step": 0.1, "min": 0, "max": 60}'::jsonb),
  ('rain', 'weather-node-rain',
    (SELECT id FROM nodes WHERE seed_key = 'weather-node-01'),
    'virtual', 'weather-node-rain',
    '{"edgexResource": "Rain", "readOnly": true, "step": 1, "min": 0, "max": 100}'::jsonb)
ON CONFLICT (edgex_device_name) DO NOTHING;

UPDATE processes
SET config = config || jsonb_build_object(
  'windSpeedDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'weather-node-wind-speed'),
  'rainDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'weather-node-rain'))
WHERE kind = 'weather-control'
  AND config->>'nodeId' = (SELECT id::text FROM nodes WHERE seed_key = 'weather-node-01')
  AND EXISTS (SELECT 1 FROM devices WHERE edgex_device_name = 'weather-node-wind-speed');

COMMIT;

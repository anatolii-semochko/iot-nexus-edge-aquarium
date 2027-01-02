-- The leak sensor on the floor under the cabinet (2027-01-02): role `leak` of the Aquarium Control node, wet = true.
-- It stops the fresh water and raises an error (plugins/aquarium/safety.ts). For the seeded aquariums with water level
-- switches; EdgeX device-list entries - extra-res/devices/aquarium-*-devices.yaml. Idempotent.
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT 'level-switch', 'Leak sensor', d.node_id, d.backend, replace(d.edgex_device_name, '-level-low', '-leak'),
  '{"edgexResource": "Level", "readOnly": true, "role": "leak"}'::jsonb
FROM devices d
WHERE d.edgex_device_name ~ '^aquarium-control-[0-9]{2}-level-low$' AND d.capabilities->>'role' = 'level-low'
ON CONFLICT (edgex_device_name) DO NOTHING;

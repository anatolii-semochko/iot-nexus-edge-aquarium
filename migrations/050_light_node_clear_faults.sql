-- The aquarium light board's fault clearing (2026-12-06): the node keeps a
-- channel's fault (open string, over power...) latched and the channel off
-- until told to clear it - frame 0x335, channel 0xFF, field 1
-- (extra-res/devices/aquarium-light-control-devices.yaml,
-- aquarium-light-can-clear-faults). The light control writes it on a
-- person's command (process command "clearFaults", the Control tab's
-- button). Real boards only, as 048. Role: light-clear-faults.
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT 'analog', 'Clear faults', n.id, 'physical', 'aquarium-light-can-clear-faults',
       '{"role": "light-clear-faults", "edgexResource": "ClearFaults"}'::jsonb
FROM nodes n
WHERE n.type = 'aquarium-light-control' AND NOT n.simulated
  AND EXISTS (SELECT 1 FROM devices d WHERE d.node_id = n.id AND d.edgex_device_name = 'aquarium-light-can-heartbeat')
ON CONFLICT (edgex_device_name) DO NOTHING;

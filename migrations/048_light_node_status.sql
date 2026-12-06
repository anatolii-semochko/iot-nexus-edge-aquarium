-- The aquarium light board's status on CAN (2026-12-06): each main
-- channel's state and string current (frame 0x337, the channel selected by
-- the device's transport prefix), the node's supply voltage and its
-- latched-fault mask (0x338) - extra-res/devices/aquarium-light-control-
-- devices.yaml, the aquarium-light-can-main-N-state / -current, -supply-
-- voltage, -faults entries. Real boards only: a light node that isn't
-- simulated and already runs on the physical devices (047); a simulated
-- node (the demo) has no such frames - no twins, nothing added.
-- Roles (plugins/aquarium-light-control/lightDevices.ts): light-state-k,
-- light-current-k (k = 1..8), light-supply-voltage, light-faults.
-- Idempotent - migrate-extra reruns every file.
WITH node AS (
  SELECT n.id FROM nodes n
  WHERE n.type = 'aquarium-light-control' AND NOT n.simulated
    AND EXISTS (SELECT 1 FROM devices d WHERE d.node_id = n.id AND d.edgex_device_name = 'aquarium-light-can-heartbeat')
),
chan AS (
  SELECT k, (SELECT replace(d.name, '(target)', '') FROM devices d, node
             WHERE d.node_id = node.id AND d.edgex_device_name = 'aquarium-light-can-main-' || (k - 1) || '-target') AS base
  FROM generate_series(1, 8) AS k
),
v AS (
  SELECT 'analog' AS type, coalesce(base, k || ' ') || '(state)' AS name, 'aquarium-light-can-main-' || (k - 1) || '-state' AS edgex,
         jsonb_build_object('role', 'light-state-' || k, 'edgexResource', 'State', 'readOnly', true) AS caps FROM chan
  UNION ALL
  SELECT 'current', coalesce(base, k || ' ') || '(current)', 'aquarium-light-can-main-' || (k - 1) || '-current',
         jsonb_build_object('role', 'light-current-' || k, 'edgexResource', 'Current', 'readOnly', true, 'unit', 'mA') FROM chan
  UNION ALL
  SELECT 'voltage', 'Supply voltage', 'aquarium-light-can-supply-voltage',
         '{"role": "light-supply-voltage", "edgexResource": "SupplyVoltage", "readOnly": true}'::jsonb
  UNION ALL
  SELECT 'analog', 'Faulted channels', 'aquarium-light-can-faults',
         '{"role": "light-faults", "edgexResource": "FaultMask", "readOnly": true}'::jsonb
)
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT v.type, v.name, node.id, 'physical', v.edgex, v.caps FROM v CROSS JOIN node
ON CONFLICT (edgex_device_name) DO NOTHING;

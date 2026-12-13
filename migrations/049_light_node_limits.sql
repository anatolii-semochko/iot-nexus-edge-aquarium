-- The aquarium light board's channel power limits (2026-12-06): each main
-- channel's limit in the node's flash - the one to set (frame 0x335) and the
-- one the node keeps (its report, 0x336); channel and field selected by the
-- device's transport prefix (extra-res/devices/aquarium-light-control-
-- devices.yaml, aquarium-light-can-main-N-max / -max-stored). The light
-- control keeps them equal to its channels' maxPowerWatts. Real boards
-- only, as 048. Roles: light-max-k, light-max-stored-k (k = 1..8).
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
  SELECT 'power' AS type, coalesce(base, k || ' ') || '(max)' AS name, 'aquarium-light-can-main-' || (k - 1) || '-max' AS edgex,
         jsonb_build_object('role', 'light-max-' || k, 'edgexResource', 'MaxPower', 'min', 0, 'step', 0.1, 'unit', 'W') AS caps FROM chan
  UNION ALL
  SELECT 'power', coalesce(base, k || ' ') || '(max stored)', 'aquarium-light-can-main-' || (k - 1) || '-max-stored',
         jsonb_build_object('role', 'light-max-stored-' || k, 'edgexResource', 'MaxPowerStored', 'readOnly', true, 'unit', 'W') FROM chan
)
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT v.type, v.name, node.id, 'physical', v.edgex, v.caps FROM v CROSS JOIN node
ON CONFLICT (edgex_device_name) DO NOTHING;

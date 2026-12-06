-- The aquarium light node on the real CAN bus (2026-12-06, the prototype
-- board): its devices move to the physical EdgeX devices
-- (extra-res/devices/aquarium-light-control-devices.yaml, the
-- aquarium-light-can-* entries - the same one-value profiles, each frame in
-- the device's own transport canId). The virtual devices stay as the
-- simulated twins: a simulated light node (the demo) keeps running on them,
-- a real one (simulated off) talks to the board.
-- Idempotent - migrate-extra reruns every file; matched by the old names.
UPDATE devices d SET backend = 'physical',
    edgex_device_name = 'aquarium-light-can-' || substring(d.edgex_device_name FROM length('aquarium-light-') + 1),
    edgex_device_name_simulated = d.edgex_device_name
  WHERE d.edgex_device_name IN (
    'aquarium-light-heartbeat',
    'aquarium-light-main-0-target', 'aquarium-light-main-1-target', 'aquarium-light-main-2-target', 'aquarium-light-main-3-target',
    'aquarium-light-main-4-target', 'aquarium-light-main-5-target', 'aquarium-light-main-6-target', 'aquarium-light-main-7-target',
    'aquarium-light-main-0-actual', 'aquarium-light-main-1-actual', 'aquarium-light-main-2-actual', 'aquarium-light-main-3-actual',
    'aquarium-light-main-4-actual', 'aquarium-light-main-5-actual', 'aquarium-light-main-6-actual', 'aquarium-light-main-7-actual',
    'aquarium-light-external-0', 'aquarium-light-external-1', 'aquarium-light-external-2', 'aquarium-light-external-3'
  );

-- The node's bus label: the board sits on can0 with the control node.
UPDATE nodes SET bus_config = '{"bus": "can0"}'::jsonb
  WHERE type = 'aquarium-light-control' AND bus_config->>'bus' = 'can2'
    AND EXISTS (SELECT 1 FROM devices WHERE node_id = nodes.id AND edgex_device_name LIKE 'aquarium-light-can-%');

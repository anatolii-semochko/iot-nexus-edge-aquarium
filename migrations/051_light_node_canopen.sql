-- The light node on CANopen (firmware 2.0, 2026-12-21, iot PLAN_SIMULATION.md stage 6): its devices move to the
-- node's CANopen objects (extra-res/devices/aquarium-light-control-canopen-devices.yaml, EdgeX names -co-) - the
-- 1.x frames' registrations (-can-) stay in EdgeX, unused. The node: bus type canopen, node-ID 10 (the firmware's
-- CANOPEN_NODE_ID), its heartbeat watched 3 s (CiA 301's consumer time - the device-service). Apply TOGETHER with
-- the board's flash to 2.0: a 1.x board answers none of this. The simulated twins are not read any more (nexus-edge
-- 2026-12-21) - cleared. Idempotent.
BEGIN;

UPDATE devices
   SET edgex_device_name = replace(edgex_device_name, 'aquarium-light-can-', 'aquarium-light-co-'),
       edgex_device_name_simulated = NULL
 WHERE edgex_device_name LIKE 'aquarium-light-can-%';

UPDATE nodes
   SET bus_type = 'canopen',
       bus_config = coalesce(bus_config, '{}'::jsonb) || '{"nodeId": 10, "heartbeat": {"timeoutMs": 3000}}'::jsonb
 WHERE seed_key = 'aquarium-light-control-01';

COMMIT;

-- The control node on CANopen (firmware 2.0, 2026-12-21, iot PLAN_SIMULATION.md stage 6): its devices move to the
-- node's CANopen objects (extra-res/devices/control-node-canopen-devices.yaml, EdgeX names control-node-co-*) - the
-- 1.x frames' registrations stay in EdgeX, unused. The node: bus type canopen, node-ID 1 (the firmware's
-- CANOPEN_NODE_ID), its heartbeat watched 3 s (CiA 301's consumer time). The pulse stays the control-node
-- process's (each write of the pulse device - an SDO write of 0x2010 - one pulse). Apply TOGETHER with the board's
-- flash to 2.0: a 1.x board answers none of this. The simulated twins are not read any more - cleared. Idempotent.
BEGIN;

UPDATE devices
   SET edgex_device_name = 'control-node-co-' || regexp_replace(edgex_device_name, '^control-node-(can-)?', ''),
       edgex_device_name_simulated = NULL
 WHERE edgex_device_name IN ('control-node-pulse', 'control-node-heartbeat')
    OR edgex_device_name LIKE 'control-node-can-%';

UPDATE nodes
   SET bus_type = 'canopen',
       bus_config = coalesce(bus_config, '{}'::jsonb) || '{"nodeId": 1, "heartbeat": {"timeoutMs": 3000}}'::jsonb
 WHERE seed_key = 'control-node-01';

COMMIT;

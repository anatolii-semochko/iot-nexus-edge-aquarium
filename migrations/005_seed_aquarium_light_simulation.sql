-- Simulation process for aquarium-light-control's own light-power-actual
-- devices (AGENTS_TO_DO.md, 2026-08-29, Simulation feature Phase 1) -
-- ramps each channel's simulated actual power toward its own target,
-- instead of it sitting at 0 forever on this fully virtual node (see
-- plugins/aquarium-light-simulation/process.ts's own file header for why).
--
-- `node_id` (not `device_id`) - one process spans the whole light node's
-- 8 channels, same "spans an entire Node" link nexus-edge core's own
-- 1690000000029 migration established `processes.node_id` for. `status`
-- starts unset in Redis - processRegistry.getStatus's own default for an
-- unset field is "on", not "off" (verified live 2026-08-29, contrary to
-- this comment's own earlier draft - see AGENTS_TO_DO.md's Phase 1 note
-- for the general implication: a simulation process seeded onto a node
-- that is NOT currently `simulated: true` would incorrectly start "on"
-- until the node's own simulated toggle is flipped at least once, since
-- Phase 0's auto-activation only fires on an actual PATCH, not
-- retroactively). Harmless here specifically - this node was already
-- `simulated: true` before this migration ran.
--
-- Idempotent on every migrate-extra re-run, same convention as
-- 003_seed_aquarium_light.sql: `processes` has no unique constraint to
-- ON CONFLICT against, so this uses WHERE NOT EXISTS instead.

INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT
  'Aquarium Light Simulation',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'simulation',
  'aquarium-light-simulation',
  -- ON/OFF (not empty) - ProcessesTable.jsx's own isOnOffActions() only
  -- renders the Switch the Simulator page's spec asks for
  -- ("В екшинах справа - свічер on/off") when a process declares exactly
  -- this pair; POST /processes/:id/action already accepts ON/OFF for any
  -- process, not gated by type.
  ARRAY['ON', 'OFF'],
  (SELECT id FROM nodes WHERE seed_key = 'aquarium-light-control-01'),
  jsonb_build_object(
    -- 8W/s - see the runner's own comment for why this is chosen against
    -- aquarium-light-control's own powerErrorGraceSeconds/maxPowerWatts.
    'rampWattsPerSecond', 8,
    'channels', jsonb_build_array(
      jsonb_build_object(
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-0-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-0-actual')),
      jsonb_build_object(
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-1-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-1-actual')),
      jsonb_build_object(
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-2-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-2-actual')),
      jsonb_build_object(
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-3-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-3-actual')),
      jsonb_build_object(
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-4-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-4-actual')),
      jsonb_build_object(
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-5-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-5-actual')),
      jsonb_build_object(
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-6-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-6-actual')),
      jsonb_build_object(
        'targetDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-7-target'),
        'actualDeviceId', (SELECT id FROM devices WHERE edgex_device_name = 'aquarium-light-main-7-actual'))
    )
  )
WHERE NOT EXISTS (SELECT 1 FROM processes WHERE kind = 'aquarium-light-simulation');

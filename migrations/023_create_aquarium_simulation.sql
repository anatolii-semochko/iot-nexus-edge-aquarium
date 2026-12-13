-- Aquarium simulation (AGENTS_TO_DO.md 2026-10-09): the model state table
-- and the simulation process of the seeded "Planted Tank" aquarium.
--
-- aquarium_process_state - one row per aquarium process: runtime state
-- that must survive a restart but isn't a setting (the simulation's model
-- state, a control process's counters and calibration curves). Written by
-- the process through plugins/aquarium/api.ts; settings stay in
-- process.config.

CREATE TABLE IF NOT EXISTS aquarium_process_state (
  process_id integer PRIMARY KEY REFERENCES processes(id) ON DELETE CASCADE,
  state jsonb NOT NULL,
  t bigint NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now()
);

-- One simulation process per aquarium - guarded by its node, not by kind
-- alone, so a second aquarium gets its own (nexus-edge AGENTS.md section 87).
INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)
SELECT
  'Planted Tank Simulation',
  (SELECT id FROM process_groups WHERE name = 'System'),
  'simulation',
  'aquarium-simulation',
  ARRAY['ON', 'OFF'],
  n.id,
  jsonb_build_object('params', '{}'::jsonb, 'faults', '{}'::jsonb, 'publishIntervalSeconds', 5)
FROM nodes n
WHERE n.seed_key = 'aquarium-control-01'
  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = 'aquarium-simulation' AND p.node_id = n.id);

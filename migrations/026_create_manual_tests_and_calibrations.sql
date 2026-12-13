-- Manual water tests and probe calibrations (AGENTS_TO_DO.md 2026-10-09,
-- T7/N4) - per aquarium (its Aquarium Control node id), never per name.
--
-- aquarium_manual_tests: a person's drop-test result (KH, GH, pH, NO3,
-- NO2, NH4, PO4, Fe). Used for statistics, the CO2 "mg/L" mode (KH), the
-- probe-vs-test check ("calibrate probe X"), and to pull the simulation.
-- aquarium_calibrations: when a probe (pH, EC, NO3, NH4, DO) was last
-- calibrated, with the procedure's own data - drives the reminders.

CREATE TABLE IF NOT EXISTS aquarium_manual_tests (
  id serial PRIMARY KEY,
  aquarium_node_id integer NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  parameter text NOT NULL CHECK (parameter IN ('KH', 'GH', 'pH', 'NO3', 'NO2', 'NH4', 'PO4', 'Fe')),
  value double precision NOT NULL,
  tested_at timestamptz NOT NULL DEFAULT now(),
  note text
);
CREATE INDEX IF NOT EXISTS aquarium_manual_tests_lookup
  ON aquarium_manual_tests (aquarium_node_id, parameter, tested_at DESC);

CREATE TABLE IF NOT EXISTS aquarium_calibrations (
  id serial PRIMARY KEY,
  aquarium_node_id integer NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  device_id integer REFERENCES devices(id) ON DELETE SET NULL,
  probe text NOT NULL CHECK (probe IN ('ph', 'ec', 'no3', 'nh4', 'do')),
  calibrated_at timestamptz NOT NULL DEFAULT now(),
  data jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS aquarium_calibrations_lookup
  ON aquarium_calibrations (aquarium_node_id, probe, calibrated_at DESC);

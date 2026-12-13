-- Aquarium history (AGENTS_TO_DO.md 2026-10-09) - one row per aquarium
-- per minute, written by its base process (aquarium-control): every gauge
-- value (plugins/aquarium/gauges.ts sampleValues, "<gauge>.<value>"),
-- on/off activities as the share of the minute they were on, electric
-- power per device ("power.<device>", W) and cumulative counters
-- ("counter.<name>"). Feeds the gauge graphs, the History and the
-- Statistic tabs. Kept two years (pruned by the insert route).
CREATE TABLE IF NOT EXISTS aquarium_history (
  aquarium_node_id integer NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  t timestamptz NOT NULL,
  v jsonb NOT NULL,
  PRIMARY KEY (aquarium_node_id, t)
);

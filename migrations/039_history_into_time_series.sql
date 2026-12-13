-- The aquarium history into the core's time series (AGENTS_TO_DO.md
-- 2026-10-16; nexus-edge migrations/1690000000060): every key of the old
-- per-minute rows (migrations/029 aquarium_history) becomes a series of
-- the aquarium's base process ("process:<controlProcessId>:<key>") - its
-- policy as plugins/aquarium/seriesDefaults.ts gives it (the base process
-- declares the same series at its start; a declared series keeps the
-- policy it has) - and every minute a point. The rows are MOVED (deleted
-- after the copy), so a rerun of this file (migrate-extra runs them all)
-- has nothing left to do. Keys of a gauge that no longer exists
-- (filterDays.*) are dropped. With TimescaleDB the hourly / daily
-- aggregates are then refreshed over the moved range once (their own
-- policies only reach a few days back) - psql's \gset / \if, so a rerun
-- with nothing moved (or a stack without the extension) skips it.
SELECT count(*) > 0 AND EXISTS (SELECT 1 FROM pg_matviews WHERE matviewname = 'samples_hourly') AS refresh_aggregates,
  date_trunc('day', min(t)) AS moved_from, date_trunc('day', max(t)) + INTERVAL '1 day' AS moved_to
FROM aquarium_history \gset

BEGIN;

INSERT INTO series (key, name, unit, process_id, value_key, kind, mode, period_s, deadband)
SELECT DISTINCT ON (p.id, k.key)
  'process:' || p.id || ':' || k.key, k.key, NULL, p.id, k.key,
  CASE
    WHEN k.key LIKE 'counter.%' THEN 'counter'
    WHEN k.key LIKE 'power.%' OR k.key LIKE 'pump%.on' OR k.key = 'uv.on'
      OR k.key IN ('temp.heating', 'o2.aeration', 'ph.supply', 'co2Days.supply') THEN 'state'
    ELSE 'gauge'
  END,
  CASE
    WHEN k.key LIKE 'power.%' OR k.key LIKE 'pump%.on' OR k.key = 'uv.on'
      OR k.key IN ('temp.heating', 'o2.aeration', 'ph.supply', 'co2Days.supply') THEN 'change'
    ELSE 'period'
  END,
  CASE
    WHEN k.key LIKE 'power.%' OR k.key LIKE 'pump%.on' OR k.key = 'uv.on'
      OR k.key IN ('temp.heating', 'o2.aeration', 'ph.supply', 'co2Days.supply') THEN NULL
    WHEN k.key LIKE 'counter.%' OR k.key LIKE 'bottle%' OR k.key LIKE 'cartridge%' OR k.key IN ('co2Days.main', 'co2Days.pressure') THEN 3600
    WHEN k.key IN ('flow.main', 'flow.power', 'clogging.main') THEN 300
    ELSE 900
  END,
  CASE WHEN k.key LIKE 'power.%' THEN 0.5 ELSE NULL END
FROM aquarium_history h
JOIN processes p ON p.kind = 'aquarium-control' AND p.node_id = h.aquarium_node_id
CROSS JOIN LATERAL jsonb_object_keys(h.v) AS k(key)
WHERE k.key NOT LIKE 'filterDays.%'
ON CONFLICT (key) DO NOTHING;

INSERT INTO samples (series_id, t, v)
SELECT s.id, h.t, kv.value::double precision
FROM aquarium_history h
JOIN processes p ON p.kind = 'aquarium-control' AND p.node_id = h.aquarium_node_id
CROSS JOIN LATERAL jsonb_each_text(h.v) AS kv
JOIN series s ON s.key = 'process:' || p.id || ':' || kv.key
ON CONFLICT (series_id, t) DO NOTHING;

DELETE FROM aquarium_history;

COMMIT;

-- (a CALL - outside the transaction)
\if :refresh_aggregates
CALL refresh_continuous_aggregate('samples_hourly', :'moved_from', :'moved_to');
CALL refresh_continuous_aggregate('samples_daily', :'moved_from', :'moved_to');
\endif

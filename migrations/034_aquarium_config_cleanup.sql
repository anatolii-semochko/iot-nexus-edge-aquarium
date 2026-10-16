-- UI audit (AGENTS_TO_DO.md 2026-10-14): fields no process reads any more,
-- removed from the saved aquarium-control configs - idempotent (removing a
-- missing key changes nothing).
-- - `treatment` - the UV treatment schedule (a treatment is a manual
--   operation now);
-- - `lowLevel.heater` - the heater reads `heater.stopOnLowLevel`;
-- - the gauges' own `target` of the values a service holds (temperature,
--   O2, flow, pH) - their targets are the controllers' settings
--   (plugins/aquarium/targets.ts).
UPDATE processes
SET config = config
  - 'treatment'
  #- '{lowLevel,heater}'
  #- '{gauges,temp.main,target}'
  #- '{gauges,o2.main,target}'
  #- '{gauges,flow.main,target}'
  #- '{gauges,ph.main,target}'
WHERE kind = 'aquarium-control';

-- The CO2 process's own bubble band and storage percents: their single
-- source is now the Bubbles / Cylinder gauges' zones (gauges.ts
-- `checkedBy`).
UPDATE processes
SET config = config
  #- '{bubbles,warnMin}' #- '{bubbles,warnMax}' #- '{bubbles,errMin}' #- '{bubbles,errMax}'
  #- '{storage,warnPercent}' #- '{storage,errorPercent}'
WHERE kind = 'aquarium-co2-control';

-- The services' own WEM levels (2026-10-14, the gear in Control) - every
-- level is in Service -> Settings -> Messages now (gauge values and
-- `signaling.levels`).
UPDATE processes
SET config = jsonb_set(config, '{services}', (
  SELECT coalesce(jsonb_object_agg(k, v - 'wem'), '{}'::jsonb) FROM jsonb_each(config->'services') AS e(k, v)
))
WHERE kind = 'aquarium-control' AND jsonb_typeof(config->'services') = 'object';

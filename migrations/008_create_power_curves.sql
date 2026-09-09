-- Power Curves ("Часово-Рівневий темплейт", AGENTS_TO_DO.md 2026-09-01
-- Light Program Editor roadmap) - a daily total-power curve,
-- independent of any one Spectral Template (Light Profile): a Program
-- (step 5, not built yet) will pick ONE Power Curve plus a list of
-- Light Profiles active during different periods of the day - the curve
-- says "how much power, in total, right now", the active Light Profile
-- at that moment says "how that power splits across channels".
--
-- `points` is a FIXED-SIZE, evenly-spaced grid, not arbitrary freeform
-- points - "рівномірних відрізків... Тут ми маємо фіксовану кількість
-- відрізків залежно від вибраного кроку. Максимум 288 відрізків.
-- Мінімум - 24" (the user's own words, 2026-09-01, after an earlier
-- sparse-points pass got corrected) - `points.length` always equals
-- `1440 / step_minutes` (24 at 60min steps, up to 288 at 5min steps),
-- an equalizer's worth of bands, each `{minute, powerWatts}` holding
-- until the next segment (a step function, not a piecewise-linear
-- curve). `step_minutes` (5/10/15/20/30/60, user-selected) changes the
-- grid's resolution - the UI resamples existing data onto the new grid
-- rather than losing it (`resampleToGrid`,
-- plugins/aquarium-light-control/ui/AquariumLightControlPowerCurvesTab.jsx).
-- Not enforced by a CHECK constraint here (Postgres CHECK can't express
-- "array length depends on another column" cleanly) - validated at the
-- route layer instead (`isValidPowerCurveGrid`, api.ts).
--
-- No `is_default` here (unlike light_templates) - a Power Curve has no
-- "the one active everywhere" concept of its own; it's Programs that
-- pick one Power Curve as their own active reference, so "default"
-- lives at the Program level (step 5), not here.
CREATE TABLE IF NOT EXISTS power_curves (
  id serial PRIMARY KEY,
  name text UNIQUE NOT NULL,
  step_minutes integer NOT NULL DEFAULT 30,
  points jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Guarded by "table is empty", same reasoning as light_templates' own
-- seed guard (migrations/004_create_light_templates.sql) - a renamed/
-- deleted first-ever seed row should not keep getting recreated by a
-- later migrate-extra re-run.
INSERT INTO power_curves (name, step_minutes, points)
  SELECT
    'Default',
    30,
    (SELECT jsonb_agg(jsonb_build_object('minute', i * 30, 'powerWatts', 0))
     FROM generate_series(0, 1440 / 30 - 1) AS i)
  WHERE NOT EXISTS (SELECT 1 FROM power_curves);

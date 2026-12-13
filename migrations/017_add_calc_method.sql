-- Smooth/Raw DMCTW calculation method (AGENTS_TO_DO.md 2026-09-12 spec:
-- "В кожній формі темплейту (окрім lightProfile, в якому постійне
-- світло) додаємо селектор Smooth/Raw... Цей селектор вибирає метод
-- розрахунку DMCTW на поточний стан (якщо зараз активний саме цей
-- type/template)"). Per-profile, not global - switching which profile
-- is active also switches which calc_method takes effect, same as
-- Max/Plant/Total already belongs to the profile row itself, not to
-- the Control tab's own transient selection state.
--
-- `light_templates` (lightProfile) deliberately excluded - it has no
-- curve of its own to interpolate (constant power all day), so
-- smooth/raw has nothing to apply to.
--
-- 'raw' is the default - step function, holding each curve point's own
-- value until the next point, matching every other per-minute lookup
-- already in this codebase (`periodAtMinute`). 'smooth' linearly
-- interpolates between consecutive curve points instead - only
-- `dmctw.ts`'s own curve-sampling cares about this value; period-to-
-- lightProfile spectrum assignment stays a hard cut either way (the
-- spec only describes interpolating the curve's own numeric power
-- values, never blending spectra across a period boundary).
ALTER TABLE power_curves ADD COLUMN IF NOT EXISTS calc_method text NOT NULL DEFAULT 'raw'
  CHECK (calc_method IN ('smooth', 'raw'));
ALTER TABLE light_programs ADD COLUMN IF NOT EXISTS calc_method text NOT NULL DEFAULT 'raw'
  CHECK (calc_method IN ('smooth', 'raw'));
ALTER TABLE weekly_profiles ADD COLUMN IF NOT EXISTS calc_method text NOT NULL DEFAULT 'raw'
  CHECK (calc_method IN ('smooth', 'raw'));
ALTER TABLE monthly_profiles ADD COLUMN IF NOT EXISTS calc_method text NOT NULL DEFAULT 'raw'
  CHECK (calc_method IN ('smooth', 'raw'));
ALTER TABLE yearly_profiles ADD COLUMN IF NOT EXISTS calc_method text NOT NULL DEFAULT 'raw'
  CHECK (calc_method IN ('smooth', 'raw'));

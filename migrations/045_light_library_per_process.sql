-- Each light its own library (iot AGENTS_TO_DO.md 2026-10-23: "an array
-- of like nodes, each with its own parameters - one process per node, its
-- templates isolated; every aquarium an isolated system"). The light
-- templates, power curves, day profiles (light_programs) and week / month /
-- year profiles were ONE catalog shared by every light process - a
-- template's spectrum is one number per channel, so a light of other
-- channels could not use it, and the stored metrics (MPT) were computed
-- against the oldest light only. Now every row belongs to an
-- aquarium-light-control process (`process_id`, deleted with it): its
-- names unique within the process, one default template / power curve and
-- one active program per process. The existing rows go to the oldest light
-- process (a database without one keeps none - there is nothing to light);
-- so does a row inserted without its process later - the seeds written
-- before this migration (a project's own, e.g. a demo's day profile).
BEGIN;

CREATE OR REPLACE FUNCTION light_library_default_process() RETURNS trigger AS $$
BEGIN
  IF NEW.process_id IS NULL THEN
    NEW.process_id := (SELECT id FROM processes WHERE kind = 'aquarium-light-control' ORDER BY id LIMIT 1);
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DO $$
DECLARE
  t text;
  light int := (SELECT id FROM processes WHERE kind = 'aquarium-light-control' ORDER BY id LIMIT 1);
BEGIN
  FOREACH t IN ARRAY ARRAY['light_templates', 'power_curves', 'light_programs', 'weekly_profiles', 'monthly_profiles', 'yearly_profiles'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = t AND column_name = 'process_id') THEN
      CONTINUE;
    END IF;
    EXECUTE format('ALTER TABLE %I ADD COLUMN process_id integer REFERENCES processes(id) ON DELETE CASCADE', t);
    IF light IS NULL THEN
      EXECUTE format('DELETE FROM %I', t);
    ELSE
      EXECUTE format('UPDATE %I SET process_id = $1', t) USING light;
    END IF;
    EXECUTE format('ALTER TABLE %I ALTER COLUMN process_id SET NOT NULL', t);
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', t, t || '_name_key');
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I UNIQUE (process_id, name)', t, t || '_process_name_key');
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION light_library_default_process()',
                   t || '_default_process', t);
  END LOOP;
END $$;

DROP INDEX IF EXISTS light_templates_is_default_unique_index;
CREATE UNIQUE INDEX IF NOT EXISTS light_templates_is_default_unique_index ON light_templates (process_id) WHERE is_default;
DROP INDEX IF EXISTS power_curves_is_default_unique_index;
CREATE UNIQUE INDEX IF NOT EXISTS power_curves_is_default_unique_index ON power_curves (process_id) WHERE is_default;
DROP INDEX IF EXISTS light_programs_is_active_unique_index;
CREATE UNIQUE INDEX IF NOT EXISTS light_programs_is_active_unique_index ON light_programs (process_id) WHERE is_active;

COMMIT;

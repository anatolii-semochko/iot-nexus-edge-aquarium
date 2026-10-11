-- Who did it (AGENTS_TO_DO.md 2026-10-11): the person who entered a
-- manual test / recorded a probe calibration - the session's user; null
-- for records made before this column existed.
ALTER TABLE aquarium_manual_tests ADD COLUMN IF NOT EXISTS author_user_id integer REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE aquarium_calibrations ADD COLUMN IF NOT EXISTS author_user_id integer REFERENCES users(id) ON DELETE SET NULL;

-- The aquarium's profile (the dashboard's Config -> Aquarium tab): what
-- it is for and its target strategy, where it is, who is responsible for
-- it. One row per aquarium (its Aquarium Control node id). Its name is
-- the node's own name; fish and plants are the control process's
-- `biology` config - neither is repeated here.
CREATE TABLE IF NOT EXISTS aquarium_profiles (
  aquarium_node_id integer PRIMARY KEY REFERENCES nodes(id) ON DELETE CASCADE,
  description text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  latitude double precision CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude double precision CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  contact_name text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  updated_by integer REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Service -> Backup (AGENTS_TO_DO.md 2026-10-14): snapshots of one
-- aquarium's configuration - the configs of its processes and its profile
-- (plugins/aquarium/api.ts builds and validates `content`). Like the core
-- Service -> Database stamps, but per aquarium and in the database.
CREATE TABLE IF NOT EXISTS aquarium_backups (
  id serial PRIMARY KEY,
  aquarium_node_id integer NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  name text NOT NULL,
  content jsonb NOT NULL,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS aquarium_backups_aquarium_index ON aquarium_backups (aquarium_node_id, created_at DESC);

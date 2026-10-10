-- Aquarium photos (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5) - the photo
-- gallery of one aquarium (its Aquarium Control node id). The files live
-- in the core Media Store under the plugin's own scope
-- (plugin-aquarium/photos/node-<id>/<media_id>.original.<ext> +
-- preview.jpg); this row is the photo's record.
--
-- source: 'upload' (a person, through the dashboard) or 'camera' (added
-- automatically later). author_user_id: who uploaded it (null for an
-- automatic one). data: anything else about the photo as JSON - e.g. the
-- AI analysis of it under data.ai.
CREATE TABLE IF NOT EXISTS aquarium_photos (
  id serial PRIMARY KEY,
  aquarium_node_id integer NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  media_id text NOT NULL,
  title text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'upload' CHECK (source IN ('upload', 'camera')),
  author_user_id integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  data jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS aquarium_photos_lookup
  ON aquarium_photos (aquarium_node_id, created_at DESC);

-- Light templates (Node Aquarium Light.txt, AGENTS_TO_DO.md 2026-08-23,
-- item 3 "Templates") - CRUD entities, NOT process.config: a template is
-- reusable, user-managed data (sunny/cloudy/dawn/dusk/moonlight/...),
-- independent of any one process instance, closer in shape to
-- message_levels or device_groups than to a process's own settings blob.
-- `channel_spectrum` is an 8-element array (main channels only - external
-- channels have no template concept at all, per the spec's own "Для
-- каналів Зовнішнього Дизайнерського освітлення немає зміни Потужності і
-- Співвідношення від Базової"), each 0-100 - the per-channel linear-
-- regulator spectrum ratio, indexed to match whatever order the owning
-- process's own `config.mainChannels` array uses (no channel name/id
-- duplicated here - the process config is the source of truth for
-- channel identity, this table only holds the spectrum numbers).
-- `base_power_watts` is the template's own overall power level -
-- multiplying the spectrum ratios and this value together, per channel,
-- is what a `light-power-target` write uses as its own commanded value
-- (plugins/aquarium-light-control/process.ts).
--
-- This table and its routes moved here from nexus-edge core
-- (AGENTS_TO_DO.md, 2026-08-24 - "Проект AQUARIUM" content must not live
-- in CORE, per the spec files' own project header) - was previously
-- created by a real node-pg-migrate migration there
-- (1690000000051_create-light-templates.ts); this file's own idempotent
-- `IF NOT EXISTS`/`ON CONFLICT` guards mean the existing live table (and
-- its data) is left untouched on this project's own already-seeded DBs,
-- while a fresh deployment still gets the table created correctly, same
-- convention 001-003's own seed files already use (idempotent on every
-- migrate-extra re-run, see 001_seed_control_node.sql's own header
-- comment). Routes now live in this project's own
-- plugins/aquarium-light-control/api.ts (apps/api/src/apiPlugins.ts's
-- existing extraDir scan auto-registers them, no core server.ts edit
-- needed).
--
-- Exactly one row is `is_default: true` at any time (enforced by a
-- partial unique index, not a CHECK - Postgres has no simple
-- single-row-true constraint otherwise) - the spec's own "Один додаємо
-- по замовчуванню автоматично, останній не видаляється" (one is added
-- by default automatically, the last one is never deletable) - "last
-- one" is enforced at the route layer (plugins/aquarium-light-control/
-- api.ts), counting rows before allowing a DELETE, not here.
CREATE TABLE IF NOT EXISTS light_templates (
  id serial PRIMARY KEY,
  name text UNIQUE NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  base_power_watts real NOT NULL DEFAULT 0,
  channel_spectrum jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS light_templates_is_default_unique_index
  ON light_templates (is_default) WHERE is_default = true;

-- Guarded by "table is empty", not `ON CONFLICT (name)` - a row named
-- exactly 'Default' is only the FIRST-EVER seed's own choice of name,
-- not a permanent identity a later migrate-extra re-run should keep
-- recreating if a user has since renamed/deleted it (confirmed live:
-- an already-customized DB with its own differently-named default
-- template, no row left named 'Default' at all, would otherwise let
-- this INSERT proceed past `ON CONFLICT (name)` and then fail the
-- partial unique index instead, since a second `is_default: true` row
-- can never coexist with the real one).
INSERT INTO light_templates (name, is_default, base_power_watts, channel_spectrum)
  SELECT 'Default', true, 0, '[0,0,0,0,0,0,0,0]'::jsonb
  WHERE NOT EXISTS (SELECT 1 FROM light_templates);

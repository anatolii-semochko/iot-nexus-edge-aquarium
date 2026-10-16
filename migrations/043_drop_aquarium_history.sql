-- The old per-minute history table (migrations/029): its rows moved into
-- the core's time series (039), nothing writes or reads it since - dropped
-- (AGENTS_TO_DO.md 2026-10-16). Migrations are applied once each now
-- (extra_migrations), and 039 runs before this on a fresh database.
DROP TABLE IF EXISTS aquarium_history;

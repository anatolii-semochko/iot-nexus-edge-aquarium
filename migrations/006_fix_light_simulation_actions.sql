-- Fixup for an environment that already ran 005 before it declared
-- `actions` (AGENTS_TO_DO.md, 2026-08-29 "СИМУЛЯЦІЯ" Phase 2) - migrate-
-- extra has no per-file tracking table (docker-compose.yml's own comment:
-- "plain psql, not a second node-pg-migrate instance"), so re-running 005
-- after editing its own INSERT is a no-op here (its WHERE NOT EXISTS
-- guard already sees the row). Idempotent on its own WHERE clause -
-- harmless to re-run once the row already has the right actions.
UPDATE processes
SET actions = ARRAY['ON', 'OFF']
WHERE kind = 'aquarium-light-simulation' AND actions <> ARRAY['ON', 'OFF'];

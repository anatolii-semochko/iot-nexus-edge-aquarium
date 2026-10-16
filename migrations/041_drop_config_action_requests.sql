-- One-shot commands left the configs (AGENTS_TO_DO.md 2026-10-16, tech
-- debt 6; nexus-edge migrations/1690000000064 process_commands): the
-- processes no longer read `config.actionRequest` - the last ones written
-- there are dropped (they were already applied). Idempotent.
UPDATE processes SET config = config - 'actionRequest' WHERE kind LIKE 'aquarium-%' AND config ? 'actionRequest';

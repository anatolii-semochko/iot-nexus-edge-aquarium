-- "Clear faults" is a command, not a state to hold (2026-12-28): the core writes
-- a device's value again as its node comes back - this one would clear the
-- board's latched faults without a person. The core's `writeIsAction`
-- (nexus-edge AGENTS.md section 6) keeps it out.
UPDATE devices SET capabilities = capabilities || '{"writeIsAction": true}'::jsonb
WHERE capabilities ->> 'role' = 'light-clear-faults';

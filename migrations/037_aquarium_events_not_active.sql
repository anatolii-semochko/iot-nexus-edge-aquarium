-- The aquarium processes' routine reports (doses, water changes,
-- refills, calibrations done, replacements) are events now - logged, never
-- active (nexus-edge processMessages.logEvents, AGENTS_TO_DO.md
-- 2026-10-15). The ones still active from before are resolved: they stay
-- in the log, leave the processes' active lists. The notices that ask for
-- an action stay (a dosing drift `check_warn_*`, a restart's
-- `*_interrupted_*`).
UPDATE log_messages m SET resolved_at = now(), updated_at = now()
FROM processes p
WHERE p.id = m.process_id
  AND p.kind IN ('aquarium-control', 'aquarium-co2-control', 'aquarium-nutrient-dosing')
  AND m.type = 'message' AND m.resolved_at IS NULL
  AND m.code NOT LIKE 'check_warn_%' AND m.code NOT LIKE '%interrupted%';

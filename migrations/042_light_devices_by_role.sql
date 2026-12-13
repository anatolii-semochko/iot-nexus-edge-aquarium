-- The light's devices by ROLE (AGENTS_TO_DO.md 2026-10-16, tech debt 12;
-- plugins/aquarium-light-control/lightDevices.ts): each device the light
-- control / light simulation configs named by id gets its role
-- (`capabilities.role`), then the ids leave the configs - the processes
-- find the devices by role on their nodes, so a light node can be cloned.
-- Channel k = the config's order, 1-based.
BEGIN;

WITH light AS (
  SELECT config FROM processes WHERE kind = 'aquarium-light-control'
),
roles(id, role) AS (
  SELECT (config->>'lightHeartbeatDeviceId')::int, 'light-heartbeat' FROM light
  UNION ALL SELECT (config->>'panelHeartbeatDeviceId')::int, 'panel-heartbeat' FROM light
  UNION ALL SELECT (config->>'displayDeviceId')::int, 'panel-display' FROM light
  UNION ALL SELECT (config->>'buzzerDeviceId')::int, 'panel-buzzer' FROM light
  UNION ALL SELECT (config->>'button1CounterDeviceId')::int, 'panel-button-auto' FROM light
  UNION ALL SELECT (config->>'button2ShortCounterDeviceId')::int, 'panel-button-manual-short' FROM light
  UNION ALL SELECT (config->>'button2LongCounterDeviceId')::int, 'panel-button-manual-long' FROM light
  UNION ALL SELECT (c->>'targetDeviceId')::int, 'light-target-' || k FROM light, jsonb_array_elements(COALESCE(config->'mainChannels', '[]')) WITH ORDINALITY AS x(c, k)
  UNION ALL SELECT (c->>'actualDeviceId')::int, 'light-actual-' || k FROM light, jsonb_array_elements(COALESCE(config->'mainChannels', '[]')) WITH ORDINALITY AS x(c, k)
  UNION ALL SELECT (c->>'deviceId')::int, 'light-dimmer-' || k FROM light, jsonb_array_elements(COALESCE(config->'externalChannels', '[]')) WITH ORDINALITY AS x(c, k)
)
UPDATE devices d
SET capabilities = jsonb_set(COALESCE(d.capabilities, '{}'::jsonb), '{role}', to_jsonb(r.role)), updated_at = now()
FROM roles r
WHERE r.id IS NOT NULL AND d.id = r.id;

UPDATE processes
SET config = (config - ARRAY['lightHeartbeatDeviceId', 'panelHeartbeatDeviceId', 'displayDeviceId', 'buzzerDeviceId',
                             'button1CounterDeviceId', 'button2ShortCounterDeviceId', 'button2LongCounterDeviceId'])
  || jsonb_build_object(
       'mainChannels', COALESCE((SELECT jsonb_agg(c - 'targetDeviceId' - 'actualDeviceId' ORDER BY k)
                                 FROM jsonb_array_elements(COALESCE(config->'mainChannels', '[]')) WITH ORDINALITY AS x(c, k)), '[]'::jsonb),
       'externalChannels', COALESCE((SELECT jsonb_agg(c - 'deviceId' ORDER BY k)
                                     FROM jsonb_array_elements(COALESCE(config->'externalChannels', '[]')) WITH ORDINALITY AS x(c, k)), '[]'::jsonb))
WHERE kind = 'aquarium-light-control';

-- the light simulation's channels: the same target / actual roles on its node
UPDATE processes SET config = config - 'channels' WHERE kind = 'aquarium-light-simulation';

COMMIT;

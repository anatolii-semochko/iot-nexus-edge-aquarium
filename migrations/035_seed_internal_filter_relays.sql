-- Internal filters (AGENTS_TO_DO.md 2026-10-13/14, step 6.12): an
-- internal filter (in the tank, its own pump - Service -> Profile ->
-- Filters) is a service of its own, switched by a relay line of the
-- Aquarium Control node - role `internal-filter-<k>`: the k-th internal
-- filter row. Up to 4 (the filter rows; was 5 until 2026-10-15 -
-- migrations/036). Virtual for now; the EdgeX
-- device-list entries - extra-res/devices/aquarium-control*-devices.yaml.
INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)
SELECT * FROM (VALUES
  ('relay', 'Internal filter 1', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01'), 'virtual', 'aquarium-control-01-internal-filter-1',
    '{"edgexResource": "Relay", "readOnly": false, "role": "internal-filter-1"}'::jsonb),
  ('relay', 'Internal filter 2', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01'), 'virtual', 'aquarium-control-01-internal-filter-2',
    '{"edgexResource": "Relay", "readOnly": false, "role": "internal-filter-2"}'::jsonb),
  ('relay', 'Internal filter 3', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01'), 'virtual', 'aquarium-control-01-internal-filter-3',
    '{"edgexResource": "Relay", "readOnly": false, "role": "internal-filter-3"}'::jsonb),
  ('relay', 'Internal filter 4', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-01'), 'virtual', 'aquarium-control-01-internal-filter-4',
    '{"edgexResource": "Relay", "readOnly": false, "role": "internal-filter-4"}'::jsonb),
  ('relay', 'Internal filter 1', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-internal-filter-1',
    '{"edgexResource": "Relay", "readOnly": false, "role": "internal-filter-1"}'::jsonb),
  ('relay', 'Internal filter 2', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-internal-filter-2',
    '{"edgexResource": "Relay", "readOnly": false, "role": "internal-filter-2"}'::jsonb),
  ('relay', 'Internal filter 3', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-internal-filter-3',
    '{"edgexResource": "Relay", "readOnly": false, "role": "internal-filter-3"}'::jsonb),
  ('relay', 'Internal filter 4', (SELECT id FROM nodes WHERE seed_key = 'aquarium-control-02'), 'virtual', 'aquarium-control-02-internal-filter-4',
    '{"edgexResource": "Relay", "readOnly": false, "role": "internal-filter-4"}'::jsonb)
) AS v(type, name, node_id, backend, edgex_device_name, capabilities)
WHERE v.node_id IS NOT NULL
ON CONFLICT (edgex_device_name) DO NOTHING;

-- The filters are limited to 4 (AGENTS_TO_DO.md 2026-10-15, Service ->
-- Profile -> Filters, MAX_FILTERS): the 5th internal filter relay of
-- migrations/035 can never be used - removed (the references to a device
-- are SET NULL / cascade). The EdgeX device-list entries and the node
-- type's role are removed with it.
DELETE FROM devices WHERE capabilities->>'role' = 'internal-filter-5';

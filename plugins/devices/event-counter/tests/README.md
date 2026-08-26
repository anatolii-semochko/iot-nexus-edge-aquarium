# Tests

No automated tests yet - consistent with `apps/device-service` and every
other device type in this repo. Verification is live `docker compose`
runs: provisioned, read via `GET /devices/:id`, value set through
`PUT /devices/:id/simulate` for a virtual instance (or a real CAN frame
for a physical one), confirmed to correctly drive
`aquarium-light-control`'s own button-press edge detection (change since
last tick, not the absolute value).

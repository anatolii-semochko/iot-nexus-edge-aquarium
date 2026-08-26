# Tests

No automated tests yet - consistent with `apps/device-service` and every
other device type in this repo. Verification is live `docker compose`
runs: provisioned, written via `PUT /devices/:id/auto`, confirmed to
round-trip through EdgeX core-command, and confirmed to correctly drive
`aquarium-light-control`'s own display-text composition (mode + template
+ power, or scrolling Warnings/Errors).

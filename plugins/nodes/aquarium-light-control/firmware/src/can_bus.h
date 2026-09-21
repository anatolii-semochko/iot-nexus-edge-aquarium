#pragma once

#include <stdint.h>

void canBusInit();

// Drains all pending frames since the last call, writes any MAIN_TARGET/
// EXTERNAL_LEVEL updates found into the given arrays (only entries that
// actually arrived this cycle are touched - callers pre-seed `updated`
// arrays with false), same "only the most recent frame per ID matters"
// convention as control-node's own canBusReceive.
//
// `mainTargetTiers` - node command scheme v2 (AGENTS_TO_DO.md
// 2026-09-21, config.h's own RAMP_TIER_* comment) - MAIN_TARGET frames
// now carry an optional 5th byte selecting the ramp speed tier for that
// channel. Only written when `mainTargetsUpdated[i]` is also true this
// cycle (same convention as the target itself) - defaults to
// RAMP_TIER_SLOW when the frame is the old 4-byte float-only shape.
void canBusReceiveTargets(float *mainTargets, uint8_t *mainTargetTiers, bool *mainTargetsUpdated,
                           float *externalLevels, bool *externalLevelsUpdated);

void canSendUint32(uint32_t id, uint32_t value);
void canSendFloat(uint32_t id, float value);

#pragma once

#include <stdint.h>

void canBusInit();

// Drains all pending frames since the last call, writes any MAIN_TARGET/
// EXTERNAL_LEVEL updates found into the given arrays (only entries that
// actually arrived this cycle are touched - callers pre-seed `updated`
// arrays with false), same "only the most recent frame per ID matters"
// convention as control-node's own canBusReceive.
void canBusReceiveTargets(float *mainTargets, bool *mainTargetsUpdated, float *externalLevels,
                           bool *externalLevelsUpdated);

void canSendUint32(uint32_t id, uint32_t value);
void canSendFloat(uint32_t id, float value);

#pragma once

#include <stdint.h>

void canBusInit();

// Returns true (and sets *outBuzzerOn) only if a fresh CAN_ID_BUZZER
// frame arrived this call - same "only touch on actual arrival"
// convention as every other node's own receive function.
bool canBusReceiveBuzzer(bool *outBuzzerOn);

void canSendUint32(uint32_t id, uint32_t value);

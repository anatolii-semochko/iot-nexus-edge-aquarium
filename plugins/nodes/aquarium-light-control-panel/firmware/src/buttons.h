#pragma once

#include <stdint.h>

void buttonsInit();

// Call every loop() - updates the three counters below in place
// whenever a debounced, classified press completes. Counters are
// free-running (same "only the change matters" idiom as ../heartbeat) -
// callers transmit them on their own schedule, this module doesn't send
// CAN frames itself.
void buttonsUpdate(unsigned long now, uint32_t *button1Presses, uint32_t *button2ShortPresses,
                    uint32_t *button2LongPresses);

#pragma once

#include <stdint.h>

void ledsInit();
void ledsStartupTest();
// pulse - NexusEdge's pulse just arrived; fault - a latched fault on some
// channel (red solid); warning - a warning (red blinking).
void ledsUpdate(unsigned long now, bool pulse, bool fault, bool warning);

#pragma once

void powerSensorsInit();

// Reads all MAIN_CHANNEL_COUNT INA226s on their own interval - returns
// true (and fills outPowerW, one entry per main channel) only on the
// cycle a fresh reading was actually taken, same "call every loop(),
// most calls return false" shape as weather-node's own sensor modules.
bool powerSensorsUpdate(unsigned long now, float *outPowerW);

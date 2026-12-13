#pragma once

#include <stdint.h>

// The channels' settings kept in flash - the one source of truth for each
// main channel's max power (NexusEdge reads and writes them over CAN).
struct Settings {
  float maxW[8];
};

// false - nothing valid in flash (every max stays 0 - the channels off).
bool settingsLoad(Settings *out);
// Writes only when something changed; false - the write failed.
bool settingsSave(const Settings &s);

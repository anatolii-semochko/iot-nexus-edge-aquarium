#pragma once

// The light node's CANopen object dictionary (node.yaml `canopen` - the same
// objects and TPDOs the device emulator builds the node from): the channels'
// values bound to CANopen objects, the writes applied to the channels.

#include <stdint.h>

struct Settings;

// settings - the max powers kept in flash (a write to 0x2105 saves them);
// settingsFromFlash - whether they came from flash (updated on a save).
void odInit(uint8_t nodeId, Settings *settings, bool *settingsFromFlash);
// The channels' live values into their objects - before the SDO answers and the TPDOs read them.
// vin / supplyA - the drivers' supply (NaN - no INA226); flags - bit 0 the INA226 answers, bit 1 the
// settings came from flash, bit 2 the watchdog restarted the node.
void odRefresh(float vin, float supplyA, uint8_t flags, unsigned long now);

struct CoObject;
struct CoTPDO;
// The dictionary's tables (a host check against node.yaml).
const CoObject *odObjects(uint16_t *count);
const CoTPDO *odTPDOs(uint8_t *count);

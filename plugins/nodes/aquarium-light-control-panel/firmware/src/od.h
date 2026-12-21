#pragma once

// The light panel's CANopen object dictionary (node.yaml `canopen` - the same
// objects and TPDOs the device emulator builds the node from).

#include <stdint.h>

struct CoObject;
struct CoTPDO;

void odInit(uint8_t nodeId);
// The button counters and the uptime into their objects.
void odRefresh(uint32_t button1, uint32_t button2Short, uint32_t button2Long, unsigned long now);
// Since the last call: the buzzer written (true and its state); the display's text written (true, the text).
bool odTakeBuzzer(bool *on);
bool odTakeDisplay(const char **text);

// The dictionary's tables (a host check against node.yaml).
const CoObject *odObjects(uint16_t *count);
const CoTPDO *odTPDOs(uint8_t *count);

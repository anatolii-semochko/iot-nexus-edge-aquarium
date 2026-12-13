#pragma once

#include <stdint.h>

// What arrived on the bus since the last canBusPoll - only the latest frame
// per ID matters.
struct CanInbox {
  bool pulse;  // NexusEdge's pulse (CAN_ID_NE_PULSE)
  bool targetUpdated[8];
  float targetW[8];
  uint8_t targetTier[8];
  bool externalUpdated[4];
  float externalPercent[4];
  // CONFIG_SET frames, in order (a short queue - the rest wait a cycle)
  uint8_t configCount;
  struct { uint8_t channel, field; float value; } config[8];
  // CONFIG_GET: a channel, CONFIG_ALL_CHANNELS, or 0xFE - none asked
  uint8_t configGet;
};

void canBusInit();
void canBusPoll(CanInbox *in);

void canSendUint32(uint32_t id, uint32_t value);
void canSendFloat(uint32_t id, float value);
void canSendConfigReport(uint8_t channel, uint8_t field, float value, bool stored);
void canSendChannelStatus(uint8_t channel, uint8_t state, float duty, float amps, float stringV);
void canSendNodeStatus(float vin, uint8_t faultMask, uint8_t warningMask, uint8_t flags);
void canSendSupply(float amps, float watts);

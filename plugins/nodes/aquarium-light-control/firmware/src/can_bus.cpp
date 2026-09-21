// Same STM32_CAN library and pattern as control-node/weather-node's own
// can_bus.cpp - see control-node's own header comment. Unlike
// weather-node (pure TX), this node both receives (main channel
// targets, external channel levels) and transmits (heartbeat, main
// channel actuals) - closer to control-node's own shape, just with many
// more IDs. UNTESTED against real hardware (config.h's own header note).

#include "can_bus.h"
#include "config.h"

#include <string.h>

#include <STM32_CAN.h>

static STM32_CAN can1(CAN1, DEF);

void canBusInit() {
  can1.begin();
  can1.setBaudRate(CAN_BITRATE);
}

static float decodeFloat(const uint8_t *buf) {
  float value;
  memcpy(&value, buf, 4);
  return value;
}

static void encodeFloat(float value, uint8_t *buf) {
  memcpy(buf, &value, 4);
}

void canBusReceiveTargets(float *mainTargets, uint8_t *mainTargetTiers, bool *mainTargetsUpdated,
                           float *externalLevels, bool *externalLevelsUpdated) {
  CAN_message_t msg;
  while (can1.read(msg)) {
    if (msg.len < 4) continue;

    if (msg.id >= CAN_ID_MAIN_TARGET_BASE && msg.id < CAN_ID_MAIN_TARGET_BASE + MAIN_CHANNEL_COUNT) {
      uint8_t i = msg.id - CAN_ID_MAIN_TARGET_BASE;
      mainTargets[i] = decodeFloat(msg.buf);
      // Byte 4 (ramp tier) is optional - the old 4-byte float-only
      // frame shape still works, defaulting to SLOW (config.h's own
      // comment on canBusReceiveTargets' declaration).
      mainTargetTiers[i] = (msg.len >= 5) ? msg.buf[4] : RAMP_TIER_SLOW;
      mainTargetsUpdated[i] = true;
    } else if (msg.id >= CAN_ID_EXTERNAL_LEVEL_BASE &&
               msg.id < CAN_ID_EXTERNAL_LEVEL_BASE + EXTERNAL_CHANNEL_COUNT) {
      uint8_t i = msg.id - CAN_ID_EXTERNAL_LEVEL_BASE;
      externalLevels[i] = decodeFloat(msg.buf);
      externalLevelsUpdated[i] = true;
    }
    // Anything else on the bus (other nodes, if sharing a segment) is
    // simply ignored - this node has no other receiver.
  }
}

void canSendUint32(uint32_t id, uint32_t value) {
  CAN_message_t msg;
  msg.id = id;
  msg.len = 4;
  msg.buf[0] = (uint8_t)(value);
  msg.buf[1] = (uint8_t)(value >> 8);
  msg.buf[2] = (uint8_t)(value >> 16);
  msg.buf[3] = (uint8_t)(value >> 24);
  can1.write(msg);
}

void canSendFloat(uint32_t id, float value) {
  CAN_message_t msg;
  msg.id = id;
  msg.len = 4;
  encodeFloat(value, msg.buf);
  can1.write(msg);
}

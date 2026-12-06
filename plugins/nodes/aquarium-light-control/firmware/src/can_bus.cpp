// The node's CAN traffic (STM32_CAN, as the control node and the weather
// node) - see config.h for the IDs and the frames' layout.
#include "can_bus.h"
#include "config.h"

#include <math.h>
#include <string.h>

#include <STM32_CAN.h>

static STM32_CAN can1(CAN1, DEF);
static const uint8_t NO_REQUEST = 0xFE;

void canBusInit() {
  can1.begin();
  can1.setBaudRate(CAN_BITRATE);
}

static float decodeFloat(const uint8_t *buf) {
  float v;
  memcpy(&v, buf, 4);
  return v;
}

void canBusPoll(CanInbox *in) {
  memset(in, 0, sizeof(*in));
  in->configGet = NO_REQUEST;
  CAN_message_t msg;
  while (can1.read(msg)) {
    const uint32_t id = msg.id;
    if (id == CAN_ID_NE_PULSE) {
      in->pulse = true;
    } else if (id >= CAN_ID_MAIN_TARGET_BASE && id < CAN_ID_MAIN_TARGET_BASE + MAIN_CHANNEL_COUNT && msg.len >= 4) {
      uint8_t i = id - CAN_ID_MAIN_TARGET_BASE;
      in->targetW[i] = decodeFloat(msg.buf);
      in->targetTier[i] = msg.len >= 5 ? msg.buf[4] : RAMP_TIER_SLOW;  // the 4-byte v1 frame - SLOW
      in->targetUpdated[i] = true;
    } else if (id >= CAN_ID_EXTERNAL_LEVEL_BASE && id < CAN_ID_EXTERNAL_LEVEL_BASE + EXTERNAL_CHANNEL_COUNT &&
               msg.len >= 4) {
      uint8_t i = id - CAN_ID_EXTERNAL_LEVEL_BASE;
      in->externalPercent[i] = decodeFloat(msg.buf);
      in->externalUpdated[i] = true;
    } else if (id == CAN_ID_CONFIG_SET && msg.len >= 2 && in->configCount < 8) {
      auto &c = in->config[in->configCount++];
      c.channel = msg.buf[0];
      c.field = msg.buf[1];
      c.value = msg.len >= 6 ? decodeFloat(msg.buf + 2) : NAN;
    } else if (id == CAN_ID_CONFIG_GET && msg.len >= 1) {
      // two requests in one cycle - answer them all
      in->configGet = (in->configGet == NO_REQUEST || in->configGet == msg.buf[0]) ? msg.buf[0] : CONFIG_ALL_CHANNELS;
    }
  }
}

static void send(uint32_t id, const uint8_t *buf, uint8_t len) {
  CAN_message_t msg;
  msg.id = id;
  msg.len = len;
  memcpy(msg.buf, buf, len);
  can1.write(msg);
}

void canSendUint32(uint32_t id, uint32_t value) {
  uint8_t b[4] = {(uint8_t)value, (uint8_t)(value >> 8), (uint8_t)(value >> 16), (uint8_t)(value >> 24)};
  send(id, b, 4);
}

void canSendFloat(uint32_t id, float value) {
  uint8_t b[4];
  memcpy(b, &value, 4);
  send(id, b, 4);
}

void canSendConfigReport(uint8_t channel, uint8_t field, float value, bool stored) {
  uint8_t b[7] = {channel, field};
  memcpy(b + 2, &value, 4);
  b[6] = stored ? 1 : 0;
  send(CAN_ID_CONFIG_REPORT, b, 7);
}

static uint16_t clampU16(float v) {
  if (!(v > 0.0f)) return 0;
  return v >= 65535.0f ? 65535 : (uint16_t)(v + 0.5f);
}

void canSendChannelStatus(uint8_t channel, uint8_t state, float duty, float amps, float stringV) {
  uint16_t d = clampU16(duty * 10000.0f), ma = clampU16(amps * 1000.0f), mv = clampU16(stringV * 1000.0f);
  uint8_t b[8] = {channel, state, (uint8_t)d, (uint8_t)(d >> 8), (uint8_t)ma, (uint8_t)(ma >> 8), (uint8_t)mv,
                  (uint8_t)(mv >> 8)};
  send(CAN_ID_CHANNEL_STATUS, b, 8);
}

void canSendNodeStatus(float vin, uint8_t faultMask, uint8_t warningMask, uint8_t flags) {
  uint8_t b[8] = {0};
  memcpy(b, &vin, 4);
  b[4] = faultMask;
  b[5] = warningMask;
  b[6] = flags;
  send(CAN_ID_NODE_STATUS, b, 8);
}

void canSendSupply(float amps, float watts) {
  uint8_t b[8];
  memcpy(b, &amps, 4);
  memcpy(b + 4, &watts, 4);
  send(CAN_ID_SUPPLY, b, 8);
}

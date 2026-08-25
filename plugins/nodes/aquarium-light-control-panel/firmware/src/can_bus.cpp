// Same STM32_CAN library and pattern as every other node's own
// can_bus.cpp - see control-node's own header comment. UNTESTED against
// real hardware (config.h's own header note).

#include "can_bus.h"
#include "config.h"

#include <STM32_CAN.h>

static STM32_CAN can1(CAN1, DEF);

void canBusInit() {
  can1.begin();
  can1.setBaudRate(CAN_BITRATE);
}

bool canBusReceiveBuzzer(bool *outBuzzerOn) {
  CAN_message_t msg;
  bool found = false;
  while (can1.read(msg)) {
    if (msg.id == CAN_ID_BUZZER && msg.len >= 1) {
      *outBuzzerOn = msg.buf[0] != 0;
      found = true;
    }
    // Anything else (display text, once that exists) is ignored for now.
  }
  return found;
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

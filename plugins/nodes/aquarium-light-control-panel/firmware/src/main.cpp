// "aquarium-light-control-panel" firmware entry point (Node Aquarium
// Light Control Panel.txt, AGENTS_TO_DO.md 2026-08-23).
//
// Simpler than aquarium-light-control's own firmware - no ramping, no
// power sensing, just: classify button presses (buttons.cpp owns the
// timing-sensitive part), drive the buzzer on/off as commanded, and
// (once the display's own CAN scheme exists - not yet, see
// oled_display.h) render whatever text arrives.
//
// UNTESTED against real hardware as of writing - see config.h's own
// header note and ../README.md before flashing.

#include <Arduino.h>

#include "buttons.h"
#include "buzzer.h"
#include "can_bus.h"
#include "config.h"
#include "oled_display.h"

static uint32_t heartbeatCounter = 0;
static uint32_t button1Presses = 0;
static uint32_t button2ShortPresses = 0;
static uint32_t button2LongPresses = 0;
static unsigned long lastHeartbeatSentAt = 0;

void setup() {
  buttonsInit();
  buzzerInit();
  oledDisplayInit();
  canBusInit();
}

void loop() {
  unsigned long now = millis();

  // 1. This node's own heartbeat, once/sec - same convention as every
  // other node.
  if (now - lastHeartbeatSentAt >= HEARTBEAT_TX_INTERVAL_MS) {
    lastHeartbeatSentAt = now;
    heartbeatCounter++;
    canSendUint32(CAN_ID_HEARTBEAT, heartbeatCounter);
  }

  // 2. Buttons - classifies presses, updates the three counters in
  // place. Transmitted unconditionally every loop() - cheap (a Uint32
  // frame), and simpler than tracking "did any counter change since
  // the last send" separately.
  buttonsUpdate(now, &button1Presses, &button2ShortPresses, &button2LongPresses);
  canSendUint32(CAN_ID_BUTTON1_PRESSES, button1Presses);
  canSendUint32(CAN_ID_BUTTON2_SHORT_PRESSES, button2ShortPresses);
  canSendUint32(CAN_ID_BUTTON2_LONG_PRESSES, button2LongPresses);

  // 3. Buzzer - plain process-driven on/off, no escalation of its own.
  bool buzzerOn;
  if (canBusReceiveBuzzer(&buzzerOn)) {
    buzzerUpdate(buzzerOn);
  }

  // 4. Display - not wired to anything yet (no CAN scheme for a String
  // value - see oled_display.h's own comment). oledDisplayShowText()
  // exists and works standalone, ready for once that's designed.
}

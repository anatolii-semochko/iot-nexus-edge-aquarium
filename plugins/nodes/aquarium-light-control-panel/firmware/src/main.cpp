// "aquarium-light-control-panel" firmware entry point (Node Aquarium
// Light Control Panel.txt, AGENTS_TO_DO.md 2026-08-23).
//
// Simpler than aquarium-light-control's own firmware - no ramping, no
// power sensing: classify button presses (buttons.cpp owns the timing-sensitive
// part), drive the buzzer on/off as commanded, render the text Nexus Edge
// writes. A CANopen node since firmware 2.0 (CiA 301; iot PLAN_SIMULATION.md):
// the button counters in TPDO1 / TPDO2, the buzzer (0x2010) and the display's
// text (0x2011 - a VISIBLE_STRING over segmented SDO) written by Nexus Edge;
// its heartbeat (0x700 + node-ID) is its liveness.
//
// UNTESTED against real hardware as of writing - see config.h's own
// header note and ../README.md before flashing.

#include <Arduino.h>

#include "buttons.h"
#include "buzzer.h"
#include "can_bus.h"
#include "canopen.h"
#include "config.h"
#include "oled_display.h"
#include "od.h"

static uint32_t button1Presses = 0;
static uint32_t button2ShortPresses = 0;
static uint32_t button2LongPresses = 0;

static void onFrame(uint32_t id, const uint8_t *data, uint8_t len) { coReceive(id, data, len); }

void setup() {
  buttonsInit();
  buzzerInit();
  oledDisplayInit();
  canBusInit();
  odInit(CANOPEN_NODE_ID);  // the boot-up message
}

void loop() {
  unsigned long now = millis();
  canBusPoll(onFrame);

  // the buttons - classified presses, three counters that only grow
  buttonsUpdate(now, &button1Presses, &button2ShortPresses, &button2LongPresses);

  // the buzzer - plain process-driven on/off, no escalation of its own
  bool buzzerOn;
  if (odTakeBuzzer(&buzzerOn)) buzzerUpdate(buzzerOn);

  // the display - the text as Nexus Edge composed it ("\n" - the second line)
  const char *text;
  if (odTakeDisplay(&text)) oledDisplayShowText(text);

  // the counters and the uptime, then the heartbeat and the TPDOs due
  odRefresh(button1Presses, button2ShortPresses, button2LongPresses, now);
  coProcess(now);
}

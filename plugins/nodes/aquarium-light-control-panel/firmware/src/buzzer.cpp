// Plain process-driven on/off buzzer - see ./buzzer.h. UNTESTED against
// real hardware (config.h's own header note).

#include "buzzer.h"
#include "config.h"

#include <Arduino.h>

static bool currentlyOn = false;

void buzzerInit() {
  pinMode(PIN_BUZZER, OUTPUT);
}

void buzzerUpdate(bool on) {
  // Only touch tone()/noTone() on an actual change - calling tone()
  // unconditionally every loop() resets the underlying timer each time
  // (STM32duino's own behavior), audible as a crackle - the exact real
  // bug control-node's own buzzer.cpp hit and fixed (AGENTS.md section
  // 51), reproduced here proactively rather than rediscovered.
  if (on == currentlyOn) return;
  currentlyOn = on;
  if (on) {
    tone(PIN_BUZZER, BUZZER_TONE_HZ);
  } else {
    noTone(PIN_BUZZER);
  }
}

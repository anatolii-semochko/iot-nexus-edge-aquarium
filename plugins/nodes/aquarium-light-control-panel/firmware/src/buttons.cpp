// Debounced press classification for both buttons - see ../../docs/
// wiring.md's own "Buttons" section for why this lives in firmware
// (persisting counters, not raw held-state, so the once/sec orchestrator
// tick can never miss a fast press). UNTESTED against real hardware
// (config.h's own header note).

#include "buttons.h"
#include "config.h"

#include <Arduino.h>

// Per-button debounce/press-tracking state. Simple momentary switches,
// same debounce idiom as control-node's own mute_button.cpp, plus press-
// duration tracking (control-node's own button has no long-press concept
// at all, so this is new here, not copied).
struct ButtonState {
  uint8_t pin;
  bool stableState = false;    // debounced: true while held
  bool lastRawState = false;
  unsigned long lastChangeAt = 0;
  unsigned long pressStartedAt = 0;
};

static ButtonState button1 = {PIN_BUTTON_1};
static ButtonState button2 = {PIN_BUTTON_2};

void buttonsInit() {
  pinMode(PIN_BUTTON_1, INPUT_PULLUP);
  pinMode(PIN_BUTTON_2, INPUT_PULLUP);
}

// Returns true exactly once, on the tick a debounced RELEASE is
// detected (i.e. a complete press just finished) - `outDurationMs` is
// how long it was held.
static bool updateDebounced(ButtonState *btn, unsigned long now, unsigned long *outDurationMs) {
  bool raw = digitalRead(btn->pin) == LOW;  // INPUT_PULLUP - pressed reads LOW
  if (raw != btn->lastRawState) {
    btn->lastRawState = raw;
    btn->lastChangeAt = now;
  }

  if (now - btn->lastChangeAt < BUTTON_DEBOUNCE_MS) return false;  // still settling

  if (raw != btn->stableState) {
    btn->stableState = raw;
    if (raw) {
      // Debounced press start.
      btn->pressStartedAt = now;
    } else {
      // Debounced release - a complete press just finished.
      *outDurationMs = now - btn->pressStartedAt;
      return true;
    }
  }
  return false;
}

void buttonsUpdate(unsigned long now, uint32_t *button1Presses, uint32_t *button2ShortPresses,
                    uint32_t *button2LongPresses) {
  unsigned long duration;

  if (updateDebounced(&button1, now, &duration)) {
    (*button1Presses)++;  // no short/long distinction for Button 1
  }

  if (updateDebounced(&button2, now, &duration)) {
    if (duration >= BUTTON2_LONG_PRESS_MS) {
      (*button2LongPresses)++;
    } else {
      (*button2ShortPresses)++;
    }
  }
}

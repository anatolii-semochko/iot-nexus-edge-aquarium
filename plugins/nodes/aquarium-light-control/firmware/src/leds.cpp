#include "leds.h"
#include "config.h"

#include <Arduino.h>

static unsigned long greenUntil = 0;
static bool greenEver = false;

void ledsInit() {
  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_LED_RED, OUTPUT);
  digitalWrite(PIN_LED_GREEN, LOW);
  digitalWrite(PIN_LED_RED, LOW);
}

void ledsStartupTest() {
  digitalWrite(PIN_LED_GREEN, HIGH);
  digitalWrite(PIN_LED_RED, HIGH);
  delay(LED_TEST_MS);
  digitalWrite(PIN_LED_GREEN, LOW);
  digitalWrite(PIN_LED_RED, LOW);
}

void ledsUpdate(unsigned long now, bool pulse, bool fault, bool warning) {
  if (pulse) {
    greenUntil = now + LED_GREEN_PULSE_ON_MS;
    greenEver = true;
  }
  digitalWrite(PIN_LED_GREEN, greenEver && (long)(greenUntil - now) > 0 ? HIGH : LOW);
  bool red = fault || (warning && (now / LED_RED_BLINK_MS) % 2 == 0);
  digitalWrite(PIN_LED_RED, red ? HIGH : LOW);
}

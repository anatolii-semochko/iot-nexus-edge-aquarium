// Thin wrapper around Adafruit_INA226 (see ../platformio.ini) - one
// instance per main channel, all sharing I2C1 at their own addresses
// (config.h's INA226_I2C_ADDRESSES, ../../docs/wiring.md). UNTESTED
// against real hardware (config.h's own header note).

#include "power_sensors.h"
#include "config.h"

#include <Arduino.h>
#include <Adafruit_INA226.h>

static Adafruit_INA226 sensors[MAIN_CHANNEL_COUNT];
static bool sensorOk[MAIN_CHANNEL_COUNT];
static unsigned long lastReadAt = 0;

void powerSensorsInit() {
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
    sensorOk[i] = sensors[i].begin(INA226_I2C_ADDRESSES[i]);
  }
}

bool powerSensorsUpdate(unsigned long now, float *outPowerW) {
  if (now - lastReadAt < POWER_READ_INTERVAL_MS) return false;
  lastReadAt = now;

  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
    outPowerW[i] = sensorOk[i] ? sensors[i].readPower() / 1000.0f : 0.0f;  // library reports mW
  }
  return true;
}

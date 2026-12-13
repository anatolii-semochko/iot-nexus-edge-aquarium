#pragma once

#include <stdint.h>

// The node's measurements: each main channel's INA219 (in its LED- wire -
// the string's current and its cathode's voltage) and the INA226 on the
// supply.
void sensorsInit();

// Channel N's average current (A) over the INA219's averaging window.
// false - the sensor didn't answer.
// Channel N's current, signed (the sensor's own offset not taken off).
bool sensorsReadCurrent(uint8_t channel, float *amps);
// Channel N's cathode voltage, converted inside its PWM "on" phase (one
// 84 us conversion triggered right after the period starts). false - no
// valid sample (the sensor, or the phase too short / missed). steady - a
// DC-dimmed channel: the continuous reading, no phase to catch.
bool sensorsSampleCathode(uint8_t channel, bool steady, float *volts);

// The supply: voltage and the board's whole current; false - the INA226
// doesn't answer.
bool sensorsReadSupply(float *volts, float *amps);
bool sensorsVinFitted();

// Thin wrapper around Adafruit_PWMServoDriver (see ../platformio.ini) -
// the PCA9685 16-channel I2C PWM driver, 12 of 16 channels used (see
// ../../docs/wiring.md). UNTESTED against real hardware (config.h's own
// header note).

#include "pca9685_driver.h"
#include "config.h"

#include <Adafruit_PWMServoDriver.h>

static Adafruit_PWMServoDriver pwm(PCA9685_I2C_ADDRESS);

void pca9685Init() {
  pwm.begin();
  pwm.setPWMFreq(PCA9685_PWM_FREQUENCY_HZ);
}

void pca9685SetDuty(uint8_t channel, uint16_t duty) {
  if (duty > PCA9685_PWM_MAX) duty = PCA9685_PWM_MAX;
  // setPWM(channel, onTime, offTime) - always turning on at count 0 and
  // off at `duty` is the standard "simple duty cycle" use of this API
  // (no phase-shifting between channels attempted).
  pwm.setPWM(channel, 0, duty);
}

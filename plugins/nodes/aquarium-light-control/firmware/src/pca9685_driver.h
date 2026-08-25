#pragma once

#include <stdint.h>

void pca9685Init();

// duty is 0-PCA9685_PWM_MAX (config.h) - the caller (main.cpp's ramp
// logic) owns converting a Watts/percent target into this raw duty.
void pca9685SetDuty(uint8_t channel, uint16_t duty);

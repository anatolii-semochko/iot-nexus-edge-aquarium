#pragma once

#include <stdint.h>

// The 12 PWM outputs on the Blue Pill's own timers (config.h's pin tables).
void pwmInit();
// duty 0..1 (clamped)
void pwmSetMain(uint8_t channel, float duty);
void pwmSetExternal(uint8_t channel, float duty);
// Blocks until main channel N's PWM period has just begun (its "on" phase,
// edge-aligned PWM1) - at most one period. Returns the period's length and
// the "on" length in microseconds, and the microseconds already gone.
bool pwmWaitPeriodStart(uint8_t channel, uint32_t *periodUs, uint32_t *onUs);
// Microseconds since main channel N's current period began.
uint32_t pwmElapsedInPeriodUs(uint8_t channel);

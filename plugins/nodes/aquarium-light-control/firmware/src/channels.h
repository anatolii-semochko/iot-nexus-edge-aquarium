#pragma once

#include <stdint.h>

// A main channel's state, as reported in CAN_ID_CHANNEL_STATUS. Codes from
// FAULT_FIRST up are latched: the channel stays off until NexusEdge clears
// it (CONFIG_FIELD_CLEAR_FAULT) or the node restarts.
enum ChannelState : uint8_t {
  STATE_OFF = 0,             // target 0
  STATE_ON = 1,              // running at its target
  STATE_NOT_CONFIGURED = 2,  // no max power stored - kept off
  STATE_LIMITED = 3,         // the target is above the max - held at the max
  STATE_UNREACHED = 4,       // warning: full duty, still under the target
  FAULT_FIRST = 10,
  FAULT_SENSOR = 10,               // its INA219 doesn't answer
  FAULT_OVER_LIMIT = 11,           // measured above the max (+ tolerance)
  FAULT_OPEN_STRING = 12,          // duty but no current
  FAULT_CURRENT_WITHOUT_PWM = 13,  // current with the duty at 0 (the driver can't be switched off)
};

void channelsInit(const float *maxW);

void channelsSetTarget(uint8_t channel, float watts, uint8_t rampTier);
// false - refused (out of range); the stored value stays.
bool channelsSetMax(uint8_t channel, float watts);
float channelsMax(uint8_t channel);
void channelsClearFault(uint8_t channel);
void channelsSetExternal(uint8_t channel, float percent);

// The ramp of the targets, every RAMP_STEP_MS.
void channelsRampStep();
// One sensor round: each channel's current read, its duty steered, its
// faults checked. vin - the supply voltage (NaN - unknown).
void channelsControl(unsigned long now, float vin);
// One channel's string voltage sampled in its "on" phase (round robin).
void channelsSampleString(float vin);

ChannelState channelsState(uint8_t channel);
float channelsDuty(uint8_t channel);
float channelsCurrentA(uint8_t channel);
float channelsPowerW(uint8_t channel);
float channelsStringV(uint8_t channel);  // NaN - not measured yet
uint8_t channelsFaultMask();
uint8_t channelsWarningMask();

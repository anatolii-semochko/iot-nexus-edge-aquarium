// "aquarium-light-control" firmware entry point (Node Aquarium Light.txt,
// AGENTS_TO_DO.md 2026-08-23).
//
// Pure I/O node, same division of responsibility as every other node
// this platform has built so far: firmware owns physical timing (the
// main-channel ramp, PWM duty), NexusEdge/the process owns policy (which
// target to command, tolerance/grace-period fault detection, per-channel
// max-power ENFORCEMENT - see FIRMWARE_MAX_CHANNEL_POWER_W's own comment
// below for why firmware only needs a generic safe ceiling, not the
// real per-channel configured limit).
//
// UNTESTED against real hardware as of writing - see config.h's own
// header note and ../README.md before flashing.

#include <Arduino.h>
#include <math.h>

#include "can_bus.h"
#include "config.h"
#include "pca9685_driver.h"
#include "power_sensors.h"

// Generic safe upper bound for the Watts-to-PWM-duty scale, NOT the
// real per-channel max power (that lives in the process's own config,
// enforced there - the process should never command a target above it
// in the first place). This is just what "100% PWM duty" corresponds
// to in Watts for this scale, until real LED hardware is chosen and
// this gets calibrated against actual INA226 readings.
static const float FIRMWARE_MAX_CHANNEL_POWER_W = 20.0f;

static uint32_t heartbeatCounter = 0;
static unsigned long lastHeartbeatSentAt = 0;
static unsigned long lastRampStepAt = 0;

static float mainTargetW[MAIN_CHANNEL_COUNT] = {0};
static float mainCurrentW[MAIN_CHANNEL_COUNT] = {0};
// Defaults to SLOW (the pre-v2 behavior) until the first MAIN_TARGET
// frame for a channel actually arrives with its own tier byte - set
// explicitly in setup() below, NOT via aggregate-initializer shorthand
// (`= {RAMP_TIER_SLOW}` would only set element 0, zero-filling the
// rest to RAMP_TIER_INSTANT).
static uint8_t mainRampTier[MAIN_CHANNEL_COUNT];
static float externalLevel[EXTERNAL_CHANNEL_COUNT] = {0};

static void applyMainChannel(uint8_t i) {
  float scaled = mainCurrentW[i] / FIRMWARE_MAX_CHANNEL_POWER_W;
  if (scaled < 0.0f) scaled = 0.0f;
  if (scaled > 1.0f) scaled = 1.0f;
  pca9685SetDuty(PCA9685_MAIN_CHANNEL_BASE + i, (uint16_t)(scaled * PCA9685_PWM_MAX));
}

static void applyExternalChannel(uint8_t i) {
  float scaled = externalLevel[i] / 100.0f;
  if (scaled < 0.0f) scaled = 0.0f;
  if (scaled > 1.0f) scaled = 1.0f;
  pca9685SetDuty(PCA9685_EXTERNAL_CHANNEL_BASE + i, (uint16_t)(scaled * PCA9685_PWM_MAX));
}

void setup() {
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) mainRampTier[i] = RAMP_TIER_SLOW;
  pca9685Init();
  powerSensorsInit();
  canBusInit();
}

void loop() {
  unsigned long now = millis();

  // 1. This node's own heartbeat, once/sec - same convention as
  // control-node/weather-node.
  if (now - lastHeartbeatSentAt >= HEARTBEAT_TX_INTERVAL_MS) {
    lastHeartbeatSentAt = now;
    heartbeatCounter++;
    canSendUint32(CAN_ID_HEARTBEAT, heartbeatCounter);
  }

  // 2. Drain CAN for fresh targets/levels - only entries that actually
  // arrived this cycle get `*Updated[i] == true`.
  bool mainTargetsUpdated[MAIN_CHANNEL_COUNT] = {false};
  bool externalLevelsUpdated[EXTERNAL_CHANNEL_COUNT] = {false};
  canBusReceiveTargets(mainTargetW, mainRampTier, mainTargetsUpdated, externalLevel, externalLevelsUpdated);

  // 3. External channels apply instantly - no ramp in firmware (spec's
  // own words: any smoothing for these is the process's job).
  for (uint8_t i = 0; i < EXTERNAL_CHANNEL_COUNT; i++) {
    if (externalLevelsUpdated[i]) applyExternalChannel(i);
  }

  // 4. Main channels ramp toward their target, stepped on their own
  // interval - a fixed-size step per tick (not "steps to arrival in N
  // ticks"), so re-targeting mid-ramp just smoothly redirects rather
  // than needing to recompute a step count. Step size now depends on
  // each channel's own selected tier (config.h's own RAMP_TIER_*
  // comment) - INSTANT snaps straight to target every tick (no ramp),
  // FAST/SLOW each get their own step size derived from their own
  // duration, same fixed RAMP_STEP_MS cadence for all three.
  if (now - lastRampStepAt >= RAMP_STEP_MS) {
    lastRampStepAt = now;
    const float stepFast = FIRMWARE_MAX_CHANNEL_POWER_W / RAMP_STEPS_FAST;
    const float stepSlow = FIRMWARE_MAX_CHANNEL_POWER_W / RAMP_STEPS_SLOW;
    for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
      if (mainRampTier[i] == RAMP_TIER_INSTANT) {
        mainCurrentW[i] = mainTargetW[i];
        applyMainChannel(i);
        continue;
      }
      const float step = (mainRampTier[i] == RAMP_TIER_FAST) ? stepFast : stepSlow;
      float delta = mainTargetW[i] - mainCurrentW[i];
      if (fabsf(delta) <= step) {
        mainCurrentW[i] = mainTargetW[i];
      } else {
        mainCurrentW[i] += (delta > 0 ? step : -step);
      }
      applyMainChannel(i);
    }
  }

  // 5. INA226 power sensors - only actually reads/sends on their own
  // interval (powerSensorsUpdate returns false most iterations).
  float actualW[MAIN_CHANNEL_COUNT];
  if (powerSensorsUpdate(now, actualW)) {
    for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
      canSendFloat(CAN_ID_MAIN_ACTUAL_BASE + i, actualW[i]);
    }
  }
}

#include "channels.h"
#include "config.h"
#include "pwm_out.h"
#include "sensors.h"

#include <Arduino.h>
#include <math.h>

struct Channel {
  float maxW;
  float targetW;
  float rampedW;
  uint8_t tier;
  float duty;
  float amps;
  float watts;
  float stringV;        // NaN until sampled
  float wattsPerDuty;   // learned: measured W per unit of duty (0 - unknown)
  unsigned long sensorOkAt;
  uint8_t overReadings;
  unsigned long openSince, darkCurrentSince, unreachedSince;
  unsigned long darkSince;  // the duty at 0 since (0 - lit)
  float zeroA;              // the INA219's offset, learned while dark
  float powerV;             // the voltage the power is figured with
  ChannelState state;
};

static Channel ch[MAIN_CHANNEL_COUNT];
static uint8_t nextSample = 0;

static bool latched(const Channel &c) { return c.state >= FAULT_FIRST; }

// The duty where the light begins: 0 for PWM, the DIM voltage the PT4115's
// current grows from for DC. The loop steers the share above it.
static float zeroDuty(uint8_t i) { return MAIN_CHANNEL_DC[i] ? DC_DIM_ZERO_V / DC_DIM_MAX_V : 0.0f; }
// The lowest duty while lit (DC - DIM in the PT4115's analog range).
static float floorDuty(uint8_t i) { return MAIN_CHANNEL_DC[i] ? DC_DIM_FLOOR_V / DC_DIM_MAX_V : 0.0f; }

static void latch(uint8_t i, ChannelState fault) {
  ch[i].state = fault;
  ch[i].duty = 0.0f;
  pwmSetMain(i, 0.0f);
}

void channelsInit(const float *maxW) {
  unsigned long now = millis();
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
    Channel &c = ch[i];
    c = Channel{};
    c.maxW = (maxW[i] > 0.0f && maxW[i] <= MAX_POWER_CEILING_W) ? maxW[i] : 0.0f;
    c.tier = RAMP_TIER_SLOW;
    c.stringV = NAN;
    c.sensorOkAt = now;
    c.state = c.maxW > 0.0f ? STATE_OFF : STATE_NOT_CONFIGURED;
    pwmSetMain(i, 0.0f);
  }
  for (uint8_t i = 0; i < EXTERNAL_CHANNEL_COUNT; i++) pwmSetExternal(i, 0.0f);
}

void channelsSetTarget(uint8_t i, float watts, uint8_t tier) {
  if (i >= MAIN_CHANNEL_COUNT) return;
  ch[i].targetW = (watts > 0.0f) ? watts : 0.0f;  // NaN -> 0
  ch[i].tier = tier <= RAMP_TIER_SLOW ? tier : RAMP_TIER_SLOW;
}

bool channelsSetMax(uint8_t i, float watts) {
  if (i >= MAIN_CHANNEL_COUNT || !(watts >= 0.0f) || watts > MAX_POWER_CEILING_W) return false;
  ch[i].maxW = watts;
  ch[i].wattsPerDuty = 0.0f;  // a new luminaire may sit behind a new max
  if (!latched(ch[i])) ch[i].state = watts > 0.0f ? STATE_OFF : STATE_NOT_CONFIGURED;
  return true;
}

float channelsMax(uint8_t i) { return i < MAIN_CHANNEL_COUNT ? ch[i].maxW : 0.0f; }

void channelsClearFault(uint8_t i) {
  if (i >= MAIN_CHANNEL_COUNT || !latched(ch[i])) return;
  Channel &c = ch[i];
  c.state = c.maxW > 0.0f ? STATE_OFF : STATE_NOT_CONFIGURED;
  c.overReadings = 0;
  c.openSince = c.darkCurrentSince = c.unreachedSince = 0;
  c.sensorOkAt = millis();
  c.rampedW = 0.0f;  // back up from dark
  c.wattsPerDuty = 0.0f;  // learned before the fault - not to be trusted
}

void channelsSetExternal(uint8_t i, float percent) {
  if (i >= EXTERNAL_CHANNEL_COUNT) return;
  pwmSetExternal(i, (percent > 0.0f ? percent : 0.0f) / 100.0f);
}

void channelsRampStep() {
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
    Channel &c = ch[i];
    float goal = c.targetW < c.maxW ? c.targetW : c.maxW;
    if (c.tier == RAMP_TIER_INSTANT || c.maxW <= 0.0f) {
      c.rampedW = goal;
      continue;
    }
    float step = c.maxW / (c.tier == RAMP_TIER_FAST ? RAMP_STEPS_FAST : RAMP_STEPS_SLOW);
    float delta = goal - c.rampedW;
    c.rampedW = fabsf(delta) <= step ? goal : c.rampedW + (delta > 0 ? step : -step);
  }
}

// How long a condition has held; since - 0 while it doesn't.
static bool heldFor(bool condition, unsigned long *since, unsigned long now, unsigned long ms) {
  if (!condition) { *since = 0; return false; }
  if (*since == 0) *since = now ? now : 1;
  return now - *since >= ms;
}

void channelsControl(unsigned long now, float vin) {
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
    Channel &c = ch[i];
    float amps = 0.0f;
    bool ok = sensorsReadCurrent(i, &amps);

    if (ok) {
      // The offset - learned while dark and settled.
      bool dark = heldFor(c.duty <= 0.0f, &c.darkSince, now, ZERO_SETTLE_MS);
      if (dark && fabsf(amps) < ZERO_MAX_A) c.zeroA += ZERO_AVERAGE * (amps - c.zeroA);
      amps -= c.zeroA;
      if (amps < 0.0f) amps = 0.0f;
      c.sensorOkAt = now;
      c.amps = amps;
      // The string's voltage - measured, or its ceiling (the anode sits at
      // the supply less the driver's sense drop): an unknown string counts
      // as the most power, so the limit errs dim, not bright.
      float supply = isnan(vin) ? VIN_FALLBACK_V : vin;
      float v = isnan(c.stringV) ? supply - DRIVER_SENSE_V : c.stringV;
      c.powerV = v > 0.0f ? v : 0.0f;
      c.watts = amps * c.powerV;
    } else if (now - c.sensorOkAt >= SENSOR_FAIL_MS && !latched(c)) {
      latch(i, FAULT_SENSOR);
    }

    // Current while dark: checked even when latched - a stuck driver is
    // worth reporting whatever state the channel was in.
    if (ok && c.state != FAULT_CURRENT_WITHOUT_PWM &&
        heldFor(c.duty <= 0.0f && amps > CURRENT_WITHOUT_PWM_A, &c.darkCurrentSince, now, CURRENT_WITHOUT_PWM_MS)) {
      latch(i, FAULT_CURRENT_WITHOUT_PWM);
    }
    if (latched(c) || !ok) continue;

    if (c.maxW <= 0.0f) {
      c.state = STATE_NOT_CONFIGURED;
      c.duty = 0.0f;
      pwmSetMain(i, 0.0f);
      continue;
    }

    // Over the limit: pulled back at once, latched when it persists.
    if (c.watts > c.maxW * (1.0f + OVER_LIMIT_TOLERANCE)) {
      if (++c.overReadings >= OVER_LIMIT_READINGS) { latch(i, FAULT_OVER_LIMIT); continue; }
      float zero = zeroDuty(i);
      if (c.duty > zero) c.duty = zero + (c.duty - zero) * c.maxW / c.watts;
    } else {
      c.overReadings = 0;
    }

    float openMin = MAIN_CHANNEL_DC[i] ? DC_OPEN_STRING_MIN_DUTY : OPEN_STRING_MIN_DUTY;
    if (heldFor(c.duty >= openMin && amps < STRING_CONDUCTS_A, &c.openSince, now, OPEN_STRING_MS)) {
      latch(i, FAULT_OPEN_STRING);
      continue;
    }

    float target = c.rampedW < c.maxW ? c.rampedW : c.maxW;
    // PWM: the duty itself; DC: the share above the DIM's zero.
    float zero = zeroDuty(i);
    float u = c.duty - zero;
    // A target whose current is under the measurable is held by the learned
    // W per duty alone - switching to the measurement on its noise would
    // hunt (2026-12-06: 0.01 W - the duty 0.09-0.40 %).
    bool targetMeasurable = c.powerV > 0.0f && target / c.powerV >= CONTROL_MEASURABLE_A;
    if (target <= 0.0f) {
      c.duty = 0.0f;
    } else if (c.amps < CONTROL_MEASURABLE_A || u < CONTROL_MIN_STEER_DUTY ||
               (!targetMeasurable && c.wattsPerDuty > 0.0f)) {
      // Too little to steer by: the learned W per duty (a target too small
      // to measure is held by it, no hunting), else up from dark - a PWM
      // channel doubling from CONTROL_START_DUTY (a 1 % target isn't
      // overshot ten times), a DC one stepping from its floor.
      // Still far under the target - the learned value is too high: it
      // shrinks, the duty grows.
      if (c.wattsPerDuty > 0.0f && targetMeasurable && c.watts < target * CONTROL_LEARNED_MIN_SHARE)
        c.wattsPerDuty *= CONTROL_LEARNED_DECAY;
      if (c.wattsPerDuty > 0.0f) u = target / c.wattsPerDuty;
      else if (MAIN_CHANNEL_DC[i]) u = (u > 0.0f ? u : 0.0f) + CONTROL_DUTY_STEP_UP;
      else u = u * 2.0f > CONTROL_START_DUTY ? u * 2.0f : CONTROL_START_DUTY;
      c.duty = zero + u;
    } else {
      if (u >= 0.05f) {
        float wpd = c.watts / u;
        c.wattsPerDuty = c.wattsPerDuty > 0.0f ? 0.8f * c.wattsPerDuty + 0.2f * wpd : wpd;
      }
      float ratio = target / c.watts;
      if (ratio < CONTROL_RATIO_MIN) ratio = CONTROL_RATIO_MIN;
      if (ratio > CONTROL_RATIO_MAX) ratio = CONTROL_RATIO_MAX;
      float gain = MAIN_CHANNEL_DC[i] ? DC_CONTROL_GAIN : CONTROL_GAIN;
      c.duty = zero + u * (1.0f + gain * (ratio - 1.0f));
    }
    if (target > 0.0f && c.duty < floorDuty(i)) c.duty = floorDuty(i);
    if (c.duty < 0.0f) c.duty = 0.0f;
    if (c.duty > 1.0f) c.duty = 1.0f;
    pwmSetMain(i, c.duty);

    bool unreached = heldFor(target > 0.0f && c.duty >= UNREACHED_DUTY && c.watts < target * (1.0f - UNREACHED_TOLERANCE),
                             &c.unreachedSince, now, UNREACHED_MS);
    if (unreached) c.state = STATE_UNREACHED;
    else if (c.targetW > c.maxW) c.state = STATE_LIMITED;
    else c.state = target > 0.0f ? STATE_ON : STATE_OFF;
  }
}

void channelsSampleString(float vin) {
  uint8_t i = nextSample;
  nextSample = (uint8_t)((nextSample + 1) % MAIN_CHANNEL_COUNT);
  Channel &c = ch[i];
  bool dc = MAIN_CHANNEL_DC[i];
  if (isnan(vin) || latched(c) || c.amps < STRING_CONDUCTS_A) return;
  if (!dc && c.duty < VSTRING_SAMPLE_MIN_DUTY) return;
  float cathode = 0.0f;
  if (!sensorsSampleCathode(i, dc, &cathode)) return;
  // PWM: in the "on" phase the string carries the driver's peak current,
  // the average over the duty. DC: the current is steady.
  float peakA = dc ? c.amps : c.amps / c.duty;
  float v = vin - DRIVER_SENSE_V - cathode - peakA * INA219_SHUNT_OHM;
  if (v >= STRING_MIN_V && v < vin) c.stringV = v;
}

ChannelState channelsState(uint8_t i) { return i < MAIN_CHANNEL_COUNT ? ch[i].state : STATE_OFF; }
float channelsDuty(uint8_t i) { return i < MAIN_CHANNEL_COUNT ? ch[i].duty : 0.0f; }
float channelsCurrentA(uint8_t i) { return i < MAIN_CHANNEL_COUNT ? ch[i].amps : 0.0f; }
float channelsPowerW(uint8_t i) { return i < MAIN_CHANNEL_COUNT ? ch[i].watts : 0.0f; }
float channelsStringV(uint8_t i) { return i < MAIN_CHANNEL_COUNT ? ch[i].stringV : NAN; }

uint8_t channelsFaultMask() {
  uint8_t m = 0;
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) if (latched(ch[i])) m |= (uint8_t)(1 << i);
  return m;
}

uint8_t channelsWarningMask() {
  uint8_t m = 0;
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++)
    if (ch[i].state == STATE_UNREACHED) m |= (uint8_t)(1 << i);  // an unused channel (no max) is no warning
  return m;
}

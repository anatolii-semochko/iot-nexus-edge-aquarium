#include "pwm_out.h"
#include "config.h"

#include <Arduino.h>
#include <HardwareTimer.h>

// One HardwareTimer per distinct TIM used by the pin tables.
static const uint8_t MAX_TIMERS = 4;
static TIM_TypeDef *timerInstances[MAX_TIMERS];
static HardwareTimer *timers[MAX_TIMERS];
static uint8_t timerCount = 0;

static HardwareTimer *timerFor(TIM_TypeDef *instance) {
  for (uint8_t i = 0; i < timerCount; i++)
    if (timerInstances[i] == instance) return timers[i];
  if (timerCount >= MAX_TIMERS) return nullptr;
  HardwareTimer *t = new HardwareTimer(instance);
  t->setOverflow(PWM_FREQUENCY_HZ, HERTZ_FORMAT);
  timerInstances[timerCount] = instance;
  timers[timerCount++] = t;
  return t;
}

// A timer channel's compare register (CCR1..CCR4 lie in a row).
static volatile uint32_t *compareOf(const PwmPin &p) { return &p.timer->CCR1 + (p.channel - 1); }

static void setupPin(const PwmPin &p) {
  HardwareTimer *t = timerFor(p.timer);
  if (!t) return;
  t->setMode(p.channel, TIMER_OUTPUT_COMPARE_PWM1, p.pin);
  t->setCaptureCompare(p.channel, 0, TICK_COMPARE_FORMAT);
  // Compare preload: a new value takes effect at the next period - a
  // pulse is never cut short or doubled by a write mid-period.
  volatile uint32_t *ccmr = p.channel <= 2 ? &p.timer->CCMR1 : &p.timer->CCMR2;
  *ccmr |= (p.channel % 2) ? TIM_CCMR1_OC1PE : TIM_CCMR1_OC2PE;
}

// The main channels' timers are driven per period from their update
// interrupt (both writes preloaded - they take effect together at the next
// period):
// - period jitter (config.h, PWM_PERIOD_JITTER): each period's length is
//   random within +-the share, every compare scaled with it - the duty
//   stays, the pulse's phase against the INA219's samples doesn't repeat;
// - pulse density (config.h, PWM_MIN_PULSE_US): a PWM channel whose pulse
//   would be shorter than the shortest gets that pulse or none per period -
//   a first-order sigma-delta in 1/16 timer ticks.
static const uint32_t DUTY_ONE = 65536;   // the duty's fixed point: 1.0
static const uint32_t SUB_TICKS = 16;     // the sigma-delta's ticks fraction
static uint32_t basePeriod = 0;           // ticks per period, no jitter
static uint32_t jitterSpan = 0;           // ticks, the whole +- span
static uint32_t minPulseTicks = 0;
static volatile uint32_t mainDuty[MAIN_CHANNEL_COUNT];  // DUTY_ONE = full
static uint32_t densityAccum[MAIN_CHANNEL_COUNT];
static uint32_t randomState = 0x9E3779B9UL;

static uint32_t nextRandom() {  // xorshift32
  randomState ^= randomState << 13;
  randomState ^= randomState >> 17;
  randomState ^= randomState << 5;
  return randomState;
}

static void onPeriod(TIM_TypeDef *instance) {
  uint32_t period = basePeriod - jitterSpan / 2 + (jitterSpan ? nextRandom() % (jitterSpan + 1) : 0);
  instance->ARR = period - 1;
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
    const PwmPin &p = MAIN_PWM_PINS[i];
    if (p.timer != instance) continue;
    uint32_t duty = mainDuty[i];
    uint32_t compare;
    if (duty >= DUTY_ONE) {
      compare = period + 1;  // past the top: no drop for a tick
    } else {
      uint32_t sub = (uint32_t)(((uint64_t)period * duty * SUB_TICKS) / DUTY_ONE);
      if (!MAIN_CHANNEL_DC[i] && sub > 0 && sub < minPulseTicks * SUB_TICKS) {
        densityAccum[i] += sub;
        compare = 0;
        if (densityAccum[i] >= minPulseTicks * SUB_TICKS) {
          densityAccum[i] -= minPulseTicks * SUB_TICKS;
          compare = minPulseTicks;
        }
      } else {
        densityAccum[i] = 0;
        compare = (sub + SUB_TICKS / 2) / SUB_TICKS;
      }
    }
    *compareOf(p) = compare;
  }
}

void pwmInit() {
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) setupPin(MAIN_PWM_PINS[i]);
  for (uint8_t i = 0; i < EXTERNAL_CHANNEL_COUNT; i++) setupPin(EXTERNAL_PWM_PINS[i]);
  HardwareTimer *first = timerFor(MAIN_PWM_PINS[0].timer);
  basePeriod = first ? first->getOverflow(TICK_FORMAT) : 0;
  jitterSpan = (uint32_t)(basePeriod * PWM_PERIOD_JITTER * 2.0f);
  minPulseTicks = (uint32_t)((uint64_t)basePeriod * PWM_MIN_PULSE_US * PWM_FREQUENCY_HZ / 1000000UL);
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
    bool seen = false;
    for (uint8_t j = 0; j < i; j++) if (MAIN_PWM_PINS[j].timer == MAIN_PWM_PINS[i].timer) seen = true;
    if (seen) continue;
    TIM_TypeDef *instance = MAIN_PWM_PINS[i].timer;
    timerFor(instance)->attachInterrupt([instance]() { onPeriod(instance); });
  }
  for (uint8_t i = 0; i < timerCount; i++) timers[i]->resume();
}

static void setDuty(const PwmPin &p, float duty) {
  HardwareTimer *t = timerFor(p.timer);
  if (!t) return;
  if (!(duty > 0.0f)) duty = 0.0f;  // NaN too
  if (duty > 1.0f) duty = 1.0f;
  uint32_t top = t->getOverflow(TICK_FORMAT);
  uint32_t ticks = (uint32_t)(duty * (float)top + 0.5f);
  // A full duty needs a compare past the top, or the output drops for a tick.
  if (duty >= 1.0f) ticks = top + 1;
  t->setCaptureCompare(p.channel, ticks, TICK_COMPARE_FORMAT);
}

void pwmSetMain(uint8_t channel, float duty) {
  if (channel >= MAIN_CHANNEL_COUNT) return;
  if (!(duty > 0.0f)) duty = 0.0f;  // NaN too
  if (duty > 1.0f) duty = 1.0f;
  // Taken up by the channel's timer at its next period start.
  mainDuty[channel] = (uint32_t)(duty * (float)DUTY_ONE + 0.5f);
}

void pwmSetExternal(uint8_t channel, float duty) {
  if (channel < EXTERNAL_CHANNEL_COUNT) setDuty(EXTERNAL_PWM_PINS[channel], duty);
}

uint32_t pwmElapsedInPeriodUs(uint8_t channel) {
  if (channel >= MAIN_CHANNEL_COUNT) return 0;
  HardwareTimer *t = timerFor(MAIN_PWM_PINS[channel].timer);
  uint32_t top = t->getOverflow(TICK_FORMAT);
  uint32_t count = t->getCount(TICK_FORMAT);
  return (uint32_t)((uint64_t)count * (1000000UL / PWM_FREQUENCY_HZ) / (top ? top : 1));
}

bool pwmWaitPeriodStart(uint8_t channel, uint32_t *periodUs, uint32_t *onUs) {
  if (channel >= MAIN_CHANNEL_COUNT) return false;
  const PwmPin &p = MAIN_PWM_PINS[channel];
  HardwareTimer *t = timerFor(p.timer);
  uint32_t top = t->getOverflow(TICK_FORMAT);
  uint32_t compare = t->getCaptureCompare(p.channel, TICK_COMPARE_FORMAT);
  *periodUs = 1000000UL / PWM_FREQUENCY_HZ;
  *onUs = (uint32_t)((uint64_t)(compare > top ? top : compare) * *periodUs / (top ? top : 1));
  // Wait for the counter to wrap: a value lower than the last one seen.
  uint32_t last = t->getCount(TICK_FORMAT);
  uint32_t startedAt = micros();
  while (micros() - startedAt < 2 * *periodUs) {
    uint32_t now = t->getCount(TICK_FORMAT);
    if (now < last) return true;
    last = now;
  }
  return false;
}

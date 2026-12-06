// The aquarium-light-control node: 8 main channels (PT4115 drivers, each
// measured by an INA219 in its LED- wire) and 4 external ones (plain PWM).
//
// The node itself holds each main channel's max power (flash; NexusEdge
// reads and writes it over CAN) and enforces it, whatever is commanded:
// the duty is steered by the measured power, held under the max, and a
// channel is switched off on a fault (over the limit, its sensor silent,
// an open string). A watchdog restarts a hung node; the PW lines' pull-downs
// keep the drivers dark while it restarts.
#include <Arduino.h>
#include <IWatchdog.h>
#include <math.h>

#include "can_bus.h"
#include "channels.h"
#include "config.h"
#include "leds.h"
#include "pwm_out.h"
#include "sensors.h"
#include "settings.h"

static Settings settings;
static bool settingsFromFlash = false;
static bool startedByWatchdog = false;
static float vin = NAN, supplyA = NAN;

static uint32_t heartbeatCounter = 0;
static unsigned long lastHeartbeatAt = 0, lastRampAt = 0, lastSensorAt = 0, lastVinAt = 0, lastSampleAt = 0,
                     lastStatusAt = 0, lastActualAt = 0;

static void reportConfig(uint8_t channel) {
  canSendConfigReport(channel, CONFIG_FIELD_MAX_W, channelsMax(channel), settingsFromFlash);
}

static void reportAllConfig() {
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) reportConfig(i);
}

static void applyConfig(uint8_t channel, uint8_t field, float value) {
  bool all = channel == CONFIG_ALL_CHANNELS;
  if (!all && channel >= MAIN_CHANNEL_COUNT) return;
  uint8_t from = all ? 0 : channel, to = all ? MAIN_CHANNEL_COUNT : channel + 1;

  if (field == CONFIG_FIELD_CLEAR_FAULT) {
    for (uint8_t i = from; i < to; i++) channelsClearFault(i);
    return;
  }
  if (field != CONFIG_FIELD_MAX_W) return;
  bool changed = false;
  for (uint8_t i = from; i < to; i++) {
    if (channelsSetMax(i, value)) {
      changed |= settings.maxW[i] != value;
      settings.maxW[i] = value;
    }
  }
  if (changed) settingsFromFlash = settingsSave(settings);
  for (uint8_t i = from; i < to; i++) reportConfig(i);  // a refused value comes back as the stored one
}

void setup() {
  startedByWatchdog = IWatchdog.isReset(true);
  pwmInit();  // every output at 0 before anything else
  ledsInit();
  ledsStartupTest();
  settingsFromFlash = settingsLoad(&settings);
  channelsInit(settings.maxW);
  sensorsInit();
  canBusInit();
  IWatchdog.begin(WATCHDOG_TIMEOUT_US);
  reportAllConfig();
}

void loop() {
  IWatchdog.reload();
  unsigned long now = millis();

  CanInbox in;
  canBusPoll(&in);
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++)
    if (in.targetUpdated[i]) channelsSetTarget(i, in.targetW[i], in.targetTier[i]);
  for (uint8_t i = 0; i < EXTERNAL_CHANNEL_COUNT; i++)
    if (in.externalUpdated[i]) channelsSetExternal(i, in.externalPercent[i]);
  for (uint8_t k = 0; k < in.configCount; k++) applyConfig(in.config[k].channel, in.config[k].field, in.config[k].value);
  if (in.configGet == CONFIG_ALL_CHANNELS) reportAllConfig();
  else if (in.configGet < MAIN_CHANNEL_COUNT) reportConfig(in.configGet);

  if (now - lastHeartbeatAt >= HEARTBEAT_TX_INTERVAL_MS) {
    lastHeartbeatAt = now;
    canSendUint32(CAN_ID_HEARTBEAT, ++heartbeatCounter);
  }

  if (now - lastVinAt >= VIN_READ_INTERVAL_MS) {
    lastVinAt = now;
    float v, a;
    bool ok = sensorsReadSupply(&v, &a);
    vin = ok ? v : NAN;
    supplyA = ok ? a : NAN;
  }

  if (now - lastRampAt >= RAMP_STEP_MS) {
    lastRampAt = now;
    channelsRampStep();
  }

  if (now - lastSensorAt >= SENSOR_READ_INTERVAL_MS) {
    lastSensorAt = now;
    channelsControl(now, vin);
  }

  if (now - lastSampleAt >= VSTRING_SAMPLE_INTERVAL_MS / MAIN_CHANNEL_COUNT) {
    lastSampleAt = now;
    channelsSampleString(vin);
  }

  if (now - lastActualAt >= ACTUAL_TX_INTERVAL_MS) {
    lastActualAt = now;
    for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) canSendFloat(CAN_ID_MAIN_ACTUAL_BASE + i, channelsPowerW(i));
  }

  if (now - lastStatusAt >= STATUS_INTERVAL_MS) {
    lastStatusAt = now;
    for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++)
      canSendChannelStatus(i, channelsState(i), channelsDuty(i), channelsCurrentA(i), channelsStringV(i));
    uint8_t flags = (sensorsVinFitted() ? 1 : 0) | (settingsFromFlash ? 2 : 0) | (startedByWatchdog ? 4 : 0);
    canSendNodeStatus(vin, channelsFaultMask(), channelsWarningMask(), flags);
    canSendSupply(supplyA, vin * supplyA);
  }

  ledsUpdate(now, in.pulse, channelsFaultMask() != 0, channelsWarningMask() != 0);
}

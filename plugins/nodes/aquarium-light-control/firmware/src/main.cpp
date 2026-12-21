// The aquarium-light-control node: 8 main channels (PT4115 drivers, each
// measured by an INA219 in its LED- wire) and 4 external ones (plain PWM).
//
// A CANopen node (CiA 301 - canopen.h, its objects od.h; firmware 2.0, iot
// PLAN_SIMULATION.md): Nexus Edge sets the targets, the external levels and
// the max powers over SDO, reads the rest over SDO and the measured powers,
// the channels' states and the supply from the node's TPDOs; the node's
// heartbeat (0x700 + node-ID) is its liveness.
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
#include "canopen.h"
#include "channels.h"
#include "config.h"
#include "leds.h"
#include "od.h"
#include "pwm_out.h"
#include "sensors.h"
#include "settings.h"

static Settings settings;
static bool settingsFromFlash = false;
static bool startedByWatchdog = false;
static float vin = NAN, supplyA = NAN;

static unsigned long lastRampAt = 0, lastSensorAt = 0, lastVinAt = 0, lastSampleAt = 0;
// a CANopen frame for this node arrived this loop - Nexus Edge talks to it (the green LED blinks)
static bool neFrame = false;

static void onFrame(uint32_t id, const uint8_t *data, uint8_t len) {
  if (coReceive(id, data, len)) neFrame = true;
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
  odInit(CANOPEN_NODE_ID, &settings, &settingsFromFlash);  // the boot-up message
}

void loop() {
  IWatchdog.reload();
  unsigned long now = millis();

  canBusPoll(onFrame);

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

  // the objects' live values, then the heartbeat and the TPDOs due
  uint8_t flags = (sensorsVinFitted() ? 1 : 0) | (settingsFromFlash ? 2 : 0) | (startedByWatchdog ? 4 : 0);
  odRefresh(vin, supplyA, flags, now);
  coProcess(now);

  ledsUpdate(now, neFrame, channelsFaultMask() != 0, channelsWarningMask() != 0);
  neFrame = false;
}

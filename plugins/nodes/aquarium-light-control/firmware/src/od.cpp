// The light node's object dictionary - see od.h and node.yaml `canopen`.
#include "od.h"

#include <math.h>
#include <string.h>

#include "can_bus.h"
#include "canopen.h"
#include "channels.h"
#include "config.h"
#include "settings.h"

// --- the communication objects (CiA 301) ---
static uint32_t deviceType = 0;  // 0x1000 - no device profile
static uint8_t errorRegister = 0;  // 0x1001 - bit 0: a latched channel fault
static uint16_t heartbeatMs = CANOPEN_HEARTBEAT_MS;  // 0x1017
static uint8_t identityCount = 4;
static uint32_t vendorId = CANOPEN_VENDOR_ID, productCode = CANOPEN_PRODUCT_CODE, revision = FIRMWARE_REVISION,
                serialNumber = 0;  // 0x1018 1..4

// --- the light's objects (the manufacturer-specific area) ---
static uint32_t uptimeS;                              // 0x2000
static float targetW[MAIN_CHANNEL_COUNT];             // 0x2100
static uint16_t actualCW[MAIN_CHANNEL_COUNT];         // 0x2101, 0.01 W
static uint8_t channelState[MAIN_CHANNEL_COUNT];      // 0x2102
static uint16_t currentMA[MAIN_CHANNEL_COUNT];        // 0x2103
static float externalPercent[EXTERNAL_CHANNEL_COUNT];  // 0x2104
static float maxSetW[MAIN_CHANNEL_COUNT];             // 0x2105
static float maxStoredW[MAIN_CHANNEL_COUNT];          // 0x2106
static uint16_t supplyCV;                             // 0x2107, 0.01 V
static uint8_t faultMask, warningMask;                // 0x2108, 0x2109
static uint8_t clearFaults;                           // 0x210A
static uint8_t nodeFlags;                             // 0x210B
static uint16_t supplyMA;                             // 0x210C

static Settings *settings;
static bool *settingsFromFlash;

static float asFloat(const uint8_t *b) {
  float v;
  memcpy(&v, b, 4);
  return v;
}

static bool writeTarget(const CoObject *o, const uint8_t *b) {
  float w = asFloat(b);
  if (!isfinite(w) || w < 0.0f) return false;
  channelsSetTarget(o->sub - 1, w, RAMP_TIER_SLOW);
  return true;
}

static bool writeExternal(const CoObject *o, const uint8_t *b) {
  float p = asFloat(b);
  if (!isfinite(p) || p < 0.0f || p > 100.0f) return false;
  channelsSetExternal(o->sub - 1, p);
  return true;
}

static bool writeMax(const CoObject *o, const uint8_t *b) {
  uint8_t i = o->sub - 1;
  float w = asFloat(b);
  if (!channelsSetMax(i, w)) return false;
  if (settings->maxW[i] != w) {
    settings->maxW[i] = w;
    *settingsFromFlash = settingsSave(*settings);
  }
  return true;
}

static bool writeClear(const CoObject *, const uint8_t *b) {
  if (b[0] != 1) return false;
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) channelsClearFault(i);
  return true;
}

static bool writeHeartbeat(const CoObject *, const uint8_t *) { return true; }

// the arrays' entries: sub 1..n
#define ARRAY8(index, size, access, arr, onWrite)                                                                  \
  {index, 1, size, access, &arr[0], onWrite}, {index, 2, size, access, &arr[1], onWrite},                           \
      {index, 3, size, access, &arr[2], onWrite}, {index, 4, size, access, &arr[3], onWrite},                       \
      {index, 5, size, access, &arr[4], onWrite}, {index, 6, size, access, &arr[5], onWrite},                       \
      {index, 7, size, access, &arr[6], onWrite}, {index, 8, size, access, &arr[7], onWrite}

static CoObject objects[] = {
    {0x1000, 0, 4, CO_RO, &deviceType, nullptr},
    {0x1001, 0, 1, CO_RO, &errorRegister, nullptr},
    {0x1017, 0, 2, CO_RW, &heartbeatMs, writeHeartbeat},
    {0x1018, 0, 1, CO_RO, &identityCount, nullptr},
    {0x1018, 1, 4, CO_RO, &vendorId, nullptr},
    {0x1018, 2, 4, CO_RO, &productCode, nullptr},
    {0x1018, 3, 4, CO_RO, &revision, nullptr},
    {0x1018, 4, 4, CO_RO, &serialNumber, nullptr},
    {0x2000, 0, 4, CO_RO, &uptimeS, nullptr},
    ARRAY8(0x2100, 4, CO_RW, targetW, writeTarget),
    ARRAY8(0x2101, 2, CO_RO, actualCW, nullptr),
    ARRAY8(0x2102, 1, CO_RO, channelState, nullptr),
    ARRAY8(0x2103, 2, CO_RO, currentMA, nullptr),
    {0x2104, 1, 4, CO_RW, &externalPercent[0], writeExternal},
    {0x2104, 2, 4, CO_RW, &externalPercent[1], writeExternal},
    {0x2104, 3, 4, CO_RW, &externalPercent[2], writeExternal},
    {0x2104, 4, 4, CO_RW, &externalPercent[3], writeExternal},
    ARRAY8(0x2105, 4, CO_RW, maxSetW, writeMax),
    ARRAY8(0x2106, 4, CO_RO, maxStoredW, nullptr),
    {0x2107, 0, 2, CO_RO, &supplyCV, nullptr},
    {0x2108, 0, 1, CO_RO, &faultMask, nullptr},
    {0x2109, 0, 1, CO_RO, &warningMask, nullptr},
    {0x210A, 0, 1, CO_RW, &clearFaults, writeClear},
    {0x210B, 0, 1, CO_RO, &nodeFlags, nullptr},
    {0x210C, 0, 2, CO_RO, &supplyMA, nullptr},
};

// the TPDOs (node.yaml canopen.tpdo): COB-IDs of the pre-defined connection set + the node-ID
static const CoMap tpdo1[] = {{0x2101, 1}, {0x2101, 2}, {0x2101, 3}, {0x2101, 4}};
static const CoMap tpdo2[] = {{0x2101, 5}, {0x2101, 6}, {0x2101, 7}, {0x2101, 8}};
static const CoMap tpdo3[] = {{0x2102, 1}, {0x2102, 2}, {0x2102, 3}, {0x2102, 4},
                              {0x2102, 5}, {0x2102, 6}, {0x2102, 7}, {0x2102, 8}};
static const CoMap tpdo4[] = {{0x2107, 0}, {0x2108, 0}, {0x2109, 0}};
static CoTPDO tpdos[] = {
    {0x180, ACTUAL_TX_INTERVAL_MS, 4, tpdo1, 0},
    {0x280, ACTUAL_TX_INTERVAL_MS, 4, tpdo2, 0},
    {0x380, STATUS_INTERVAL_MS, 8, tpdo3, 0},
    {0x480, STATUS_INTERVAL_MS, 3, tpdo4, 0},
};

static uint16_t clampU16(float v) {
  if (!(v > 0.0f)) return 0;
  return v >= 65535.0f ? 65535 : (uint16_t)(v + 0.5f);
}

// the chip's unique id (96 bits at 0x1FFFF7E8 on an STM32F103), folded into the serial number
static uint32_t chipSerial() {
  const uint32_t *uid = (const uint32_t *)0x1FFFF7E8;
  return uid[0] ^ uid[1] ^ uid[2];
}

void odInit(uint8_t nodeId, Settings *s, bool *fromFlash) {
  settings = s;
  settingsFromFlash = fromFlash;
  serialNumber = chipSerial();
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) maxSetW[i] = s->maxW[i];
  for (uint8_t t = 0; t < sizeof(tpdos) / sizeof(tpdos[0]); t++) tpdos[t].cobId += nodeId;
  coInit(nodeId, objects, sizeof(objects) / sizeof(objects[0]), tpdos, sizeof(tpdos) / sizeof(tpdos[0]), &heartbeatMs,
         canBusSend);
}

void odRefresh(float vin, float supplyA, uint8_t flags, unsigned long now) {
  uptimeS = now / 1000;
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++) {
    actualCW[i] = clampU16(channelsPowerW(i) * 100.0f);
    channelState[i] = channelsState(i);
    currentMA[i] = clampU16(channelsCurrentA(i) * 1000.0f);
    maxStoredW[i] = channelsMax(i);
  }
  supplyCV = clampU16(vin * 100.0f);
  supplyMA = clampU16(supplyA * 1000.0f);
  nodeFlags = flags;
  faultMask = channelsFaultMask();
  warningMask = channelsWarningMask();
  errorRegister = faultMask ? 0x01 : 0x00;
  clearFaults = 0;
}

// The tables as they are (a host check against node.yaml - test/host/od_check.py).
const CoObject *odObjects(uint16_t *count) {
  *count = sizeof(objects) / sizeof(objects[0]);
  return objects;
}
const CoTPDO *odTPDOs(uint8_t *count) {
  *count = sizeof(tpdos) / sizeof(tpdos[0]);
  return tpdos;
}

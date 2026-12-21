// The light panel's object dictionary - see od.h and node.yaml `canopen`.
#include "od.h"

#include "can_bus.h"
#include "canopen.h"
#include "config.h"

// --- the communication objects (CiA 301) ---
static uint32_t deviceType = 0;  // 0x1000 - no device profile
static uint8_t errorRegister = 0;  // 0x1001
static uint16_t heartbeatMs = CANOPEN_HEARTBEAT_MS;  // 0x1017
static uint8_t identityCount = 4;
static uint32_t vendorId = CANOPEN_VENDOR_ID, productCode = CANOPEN_PRODUCT_CODE, revision = FIRMWARE_REVISION,
                serialNumber = 0;  // 0x1018 1..4

// --- the panel's objects (the manufacturer-specific area) ---
static uint32_t uptimeS;                                   // 0x2000
static uint32_t button1Presses, button2Short, button2Long;  // 0x2001 - 0x2003
static uint8_t buzzer;                                     // 0x2010
static char display[DISPLAY_TEXT_BYTES + 1];               // 0x2011 (+ a NUL the bus never fills)

static bool buzzerWritten = false, displayWritten = false;

static bool writeBuzzer(const CoObject *, const uint8_t *) {
  buzzerWritten = true;
  return true;
}

static bool writeDisplay(const CoObject *, const uint8_t *) {
  displayWritten = true;
  return true;
}

static bool acceptAny(const CoObject *, const uint8_t *) { return true; }

static CoObject objects[] = {
    {0x1000, 0, 4, CO_RO, &deviceType, nullptr},
    {0x1001, 0, 1, CO_RO, &errorRegister, nullptr},
    {0x1017, 0, 2, CO_RW, &heartbeatMs, acceptAny},
    {0x1018, 0, 1, CO_RO, &identityCount, nullptr},
    {0x1018, 1, 4, CO_RO, &vendorId, nullptr},
    {0x1018, 2, 4, CO_RO, &productCode, nullptr},
    {0x1018, 3, 4, CO_RO, &revision, nullptr},
    {0x1018, 4, 4, CO_RO, &serialNumber, nullptr},
    {0x2000, 0, 4, CO_RO, &uptimeS, nullptr},
    {0x2001, 0, 4, CO_RO, &button1Presses, nullptr},
    {0x2002, 0, 4, CO_RO, &button2Short, nullptr},
    {0x2003, 0, 4, CO_RO, &button2Long, nullptr},
    {0x2010, 0, 1, CO_RW, &buzzer, writeBuzzer},
    {0x2011, 0, DISPLAY_TEXT_BYTES, CO_RW, display, writeDisplay},
};

// the TPDOs (node.yaml canopen.tpdo): COB-IDs of the pre-defined connection set + the node-ID
static const CoMap tpdo1[] = {{0x2001, 0}, {0x2002, 0}};
static const CoMap tpdo2[] = {{0x2003, 0}};
static CoTPDO tpdos[] = {
    {0x180, BUTTON_TPDO_MS, 2, tpdo1, 0},
    {0x280, BUTTON_TPDO_MS, 1, tpdo2, 0},
};

// the chip's unique id (96 bits at 0x1FFFF7E8 on an STM32F103), folded into the serial number
static uint32_t chipSerial() {
  const uint32_t *uid = (const uint32_t *)0x1FFFF7E8;
  return uid[0] ^ uid[1] ^ uid[2];
}

void odInit(uint8_t nodeId) {
  serialNumber = chipSerial();
  for (uint8_t t = 0; t < sizeof(tpdos) / sizeof(tpdos[0]); t++) tpdos[t].cobId += nodeId;
  coInit(nodeId, objects, sizeof(objects) / sizeof(objects[0]), tpdos, sizeof(tpdos) / sizeof(tpdos[0]), &heartbeatMs,
         canBusSend);
}

void odRefresh(uint32_t b1, uint32_t b2s, uint32_t b2l, unsigned long now) {
  button1Presses = b1;
  button2Short = b2s;
  button2Long = b2l;
  uptimeS = now / 1000;
}

bool odTakeBuzzer(bool *on) {
  if (!buzzerWritten) return false;
  buzzerWritten = false;
  *on = buzzer != 0;
  return true;
}

bool odTakeDisplay(const char **text) {
  if (!displayWritten) return false;
  displayWritten = false;
  display[DISPLAY_TEXT_BYTES] = 0;
  *text = display;
  return true;
}

const CoObject *odObjects(uint16_t *count) {
  *count = sizeof(objects) / sizeof(objects[0]);
  return objects;
}

const CoTPDO *odTPDOs(uint8_t *count) {
  *count = sizeof(tpdos) / sizeof(tpdos[0]);
  return tpdos;
}

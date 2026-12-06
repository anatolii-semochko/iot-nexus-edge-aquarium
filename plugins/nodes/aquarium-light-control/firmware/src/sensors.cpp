#include "sensors.h"
#include "config.h"
#include "pwm_out.h"
#include "soft_i2c.h"

#include <Arduino.h>
#include <Wire.h>

static const uint8_t REG_CONFIG = 0x00;
static const uint8_t REG_SHUNT = 0x01;  // signed; INA219: LSB 10 uV, INA226: LSB 2.5 uV
static const uint8_t REG_BUS = 0x02;    // INA219: bits 15..3, LSB 4 mV; INA226: LSB 1.25 mV
static const uint8_t REG_INA226_ID = 0xFE;
static const uint16_t TI_ID = 0x5449;

static TwoWire bus2(PIN_I2C2_SDA, PIN_I2C2_SCL);
static bool vinFitted = false;

static TwoWire &busOf(uint8_t channel) { return INA219_BUS[channel] == 2 ? bus2 : Wire; }

static bool writeRegister(TwoWire &w, uint8_t address, uint8_t reg, uint16_t value) {
  w.beginTransmission(address);
  w.write(reg);
  w.write((uint8_t)(value >> 8));
  w.write((uint8_t)(value & 0xFF));
  return w.endTransmission() == 0;
}

static bool readRegister(TwoWire &w, uint8_t address, uint8_t reg, uint16_t *value) {
  w.beginTransmission(address);
  w.write(reg);
  if (w.endTransmission(false) != 0) return false;
  if (w.requestFrom(address, (uint8_t)2) != 2) return false;
  uint16_t hi = w.read();
  uint16_t lo = w.read();
  *value = (uint16_t)((hi << 8) | lo);
  return true;
}

void sensorsInit() {
  Wire.setSDA(PIN_I2C1_SDA);
  Wire.setSCL(PIN_I2C1_SCL);
  Wire.begin();
  Wire.setClock(I2C_CLOCK_HZ);
  bus2.begin();
  bus2.setClock(I2C_CLOCK_HZ);
  for (uint8_t i = 0; i < MAIN_CHANNEL_COUNT; i++)
    writeRegister(busOf(i), INA219_ADDRESS[i], REG_CONFIG, INA219_CONFIG_CONTINUOUS);

  softI2cInit(PIN_SOFT_I2C_SCL, PIN_SOFT_I2C_SDA, SOFT_I2C_HALF_PERIOD_US);
  uint16_t id = 0;
  vinFitted = softI2cReadRegister(INA226_ADDRESS, REG_INA226_ID, &id) && id == TI_ID &&
              softI2cWriteRegister(INA226_ADDRESS, REG_CONFIG, INA226_CONFIG);
}

bool sensorsReadCurrent(uint8_t channel, float *amps) {
  if (channel >= MAIN_CHANNEL_COUNT) return false;
  uint16_t raw = 0;
  if (!readRegister(busOf(channel), INA219_ADDRESS[channel], REG_SHUNT, &raw)) return false;
  // Signed - the caller takes the sensor's offset off first.
  *amps = (int16_t)raw * 0.00001f / INA219_SHUNT_OHM;
  return true;
}

bool sensorsSampleCathode(uint8_t channel, bool steady, float *volts) {
  if (channel >= MAIN_CHANNEL_COUNT) return false;
  TwoWire &w = busOf(channel);
  const uint8_t address = INA219_ADDRESS[channel];
  if (steady) {
    // A steady current: the continuous (averaged) bus reading as it is.
    uint16_t raw = 0;
    if (!readRegister(w, address, REG_BUS, &raw) || (raw & 0x0001)) return false;
    *volts = (raw >> 3) * 0.004f;
    return true;
  }
  uint32_t periodUs = 0, onUs = 0;
  if (!pwmWaitPeriodStart(channel, &periodUs, &onUs)) return false;
  // The conversion starts at the write's STOP and must end inside "on".
  bool written = writeRegister(w, address, REG_CONFIG, INA219_CONFIG_BUS_ONE_SHOT);
  uint32_t startedUs = pwmElapsedInPeriodUs(channel);
  bool inPhase = written && startedUs + INA219_BUS_ONE_SHOT_US < onUs;
  delayMicroseconds(INA219_BUS_ONE_SHOT_US + 20);
  uint16_t raw = 0;
  bool read = readRegister(w, address, REG_BUS, &raw);
  // Back to continuous averaging whatever happened.
  writeRegister(w, address, REG_CONFIG, INA219_CONFIG_CONTINUOUS);
  // bit 1 - conversion ready, bit 0 - overflow
  if (!inPhase || !read || !(raw & 0x0002) || (raw & 0x0001)) return false;
  *volts = (raw >> 3) * 0.004f;
  return true;
}

bool sensorsReadSupply(float *volts, float *amps) {
  if (!vinFitted) return false;
  uint16_t bus = 0, shunt = 0;
  if (!softI2cReadRegister(INA226_ADDRESS, REG_BUS, &bus)) return false;
  if (!softI2cReadRegister(INA226_ADDRESS, REG_SHUNT, &shunt)) return false;
  *volts = bus * 0.00125f;
  *amps = (int16_t)shunt * 0.0000025f / INA226_SHUNT_OHM;
  return true;
}

bool sensorsVinFitted() { return vinFitted; }

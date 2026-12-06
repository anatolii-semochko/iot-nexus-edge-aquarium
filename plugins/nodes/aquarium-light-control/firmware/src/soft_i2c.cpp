#include "soft_i2c.h"

#include <Arduino.h>

static uint32_t scl, sda, halfUs;

// Open drain: low - drive low; high - release (input, the pull-up wins).
static void sclLow() { pinMode(scl, OUTPUT); digitalWrite(scl, LOW); }
static void sclHigh() {
  pinMode(scl, INPUT);
  // Clock stretching: wait while the slave holds SCL low (bounded).
  for (uint16_t i = 0; i < 1000 && digitalRead(scl) == LOW; i++) delayMicroseconds(1);
}
static void sdaLow() { pinMode(sda, OUTPUT); digitalWrite(sda, LOW); }
static void sdaHigh() { pinMode(sda, INPUT); }
static void pause() { delayMicroseconds(halfUs); }

static void start() { sdaHigh(); sclHigh(); pause(); sdaLow(); pause(); sclLow(); }
static void stop() { sdaLow(); pause(); sclHigh(); pause(); sdaHigh(); pause(); }

// true - the slave acknowledged
static bool writeByte(uint8_t b) {
  for (uint8_t i = 0; i < 8; i++) {
    if (b & 0x80) sdaHigh(); else sdaLow();
    b <<= 1;
    pause(); sclHigh(); pause(); sclLow();
  }
  sdaHigh(); pause(); sclHigh(); pause();
  bool ack = digitalRead(sda) == LOW;
  sclLow();
  return ack;
}

static uint8_t readByte(bool ack) {
  uint8_t b = 0;
  sdaHigh();
  for (uint8_t i = 0; i < 8; i++) {
    pause(); sclHigh(); pause();
    b = (uint8_t)((b << 1) | (digitalRead(sda) == HIGH ? 1 : 0));
    sclLow();
  }
  if (ack) sdaLow(); else sdaHigh();
  pause(); sclHigh(); pause(); sclLow(); sdaHigh();
  return b;
}

void softI2cInit(uint32_t sclPin, uint32_t sdaPin, uint32_t halfPeriodUs) {
  scl = sclPin; sda = sdaPin; halfUs = halfPeriodUs;
  sdaHigh(); sclHigh();
}

bool softI2cWriteRegister(uint8_t address, uint8_t reg, uint16_t value) {
  start();
  bool ok = writeByte((uint8_t)(address << 1)) && writeByte(reg) && writeByte((uint8_t)(value >> 8)) &&
            writeByte((uint8_t)(value & 0xFF));
  stop();
  return ok;
}

bool softI2cReadRegister(uint8_t address, uint8_t reg, uint16_t *value) {
  start();
  bool ok = writeByte((uint8_t)(address << 1)) && writeByte(reg);
  if (!ok) { stop(); return false; }
  start();  // repeated start
  if (!writeByte((uint8_t)((address << 1) | 1))) { stop(); return false; }
  uint8_t hi = readByte(true);
  uint8_t lo = readByte(false);
  stop();
  *value = (uint16_t)((hi << 8) | lo);
  return true;
}

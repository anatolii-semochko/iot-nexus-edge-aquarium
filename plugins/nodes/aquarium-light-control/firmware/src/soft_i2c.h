#pragma once

#include <stdint.h>

// A bit-banged I2C master on two GPIOs (open drain - the slave module's own
// pull-ups hold the lines high). For one slow sensor beside the two
// hardware buses.
void softI2cInit(uint32_t sclPin, uint32_t sdaPin, uint32_t halfPeriodUs);
bool softI2cWriteRegister(uint8_t address, uint8_t reg, uint16_t value);
bool softI2cReadRegister(uint8_t address, uint8_t reg, uint16_t *value);

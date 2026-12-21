#pragma once
// A host stand-in for the board's headers (STM32duino) - only what config.h
// names, for the host checks (test/host); never built for the board.
#include <cmath>
#include <cstdint>
typedef struct {
  int unused;
} TIM_TypeDef;
static TIM_TypeDef tim_[4];
#define TIM1 (&tim_[0])
#define TIM2 (&tim_[1])
#define TIM3 (&tim_[2])
#define TIM4 (&tim_[3])
enum PinName { PA_0, PA_1, PA_2, PA_3, PA_6, PA_7_ALT1, PA_8, PA_9, PA_10, PB_0_ALT1, PB_1_ALT1, PB_8 };
enum { PA7 = 100, PA9, PA10, PB0, PB1, PB6, PB7, PB10, PB11, PB12, PB13, PB14, PB15 };
#define I2C1 nullptr

// All tunable values of the aquarium-light-control node live here (same
// convention as the control node: every timer, delay, frequency and limit is
// a named constant, never inline).
//
// Board: the perfboard prototype of 2026-12-02 (iot AGENTS_TO_DO.md,
// "нода освітлення" - photos IMG_3089 / IMG_3090) - a Blue Pill, an
// 8-channel and a 4-channel PT4115 driver module, 8 x INA219 (one per main
// channel, in the channel's LED- wire), 1 x INA226 (WCMCU-226, the supply
// voltage), a WCMCU-230 CAN transceiver. See ../docs/wiring.md.
#pragma once

#include <Arduino.h>

// ---------------------------------------------------------------------
// Channels
// ---------------------------------------------------------------------
#define MAIN_CHANNEL_COUNT 8
#define EXTERNAL_CHANNEL_COUNT 4

// ---------------------------------------------------------------------
// PWM - the Blue Pill's own timers (no PCA9685). A PT4115's DIM input is
// "full on" when left floating, so every PW line has a 10 kOhm pull-down on
// the board: a resetting or unflashed MCU keeps the LEDs dark.
// ---------------------------------------------------------------------
#define PWM_FREQUENCY_HZ 1000

struct PwmPin {
  TIM_TypeDef *timer;
  uint8_t channel;  // the timer's channel, 1..4
  // A PinName, not an Arduino pin number: on the Blue Pill variant PA7, PB0
  // and PB1 map to TIM1's complementary outputs first (CH1N..CH3N), so their
  // TIM3 function is named explicitly (_ALT1) - a pin whose map entry does
  // not match its timer channel traps HardwareTimer::setMode in Error_Handler.
  PinName pin;
};

// The shortest pulse a PT4115 turns into light reliably: shorter ones give
// little or nothing (2026-12-06: 13 us - ~0 mA, 33 us - 70 % of the
// expected). A PWM channel's duty under PWM_MIN_PULSE_US x frequency is made
// of pulses this long, some periods skipped (pulse density: the skipped
// share sets the average) - a low level stays exact, the INA219's 68 ms
// averaging sees the mean. The pattern repeats at 1 kHz x duty / min share:
// 1 % at 25 us - every 2.5th period (400 Hz).
#define PWM_MIN_PULSE_US 25
// The main channels' PWM period varies at random by +- this share each
// period (the duty kept): a fixed period beats against the INA219's 532 us
// samples - a steady 3 % read 21-27 mA in turn, the loop chased it and the
// light pulsed (2026-12-06).
#define PWM_PERIOD_JITTER 0.12f

// Main channels 1..8: TIM2 CH1-4, TIM3 CH1-4.
static const PwmPin MAIN_PWM_PINS[MAIN_CHANNEL_COUNT] = {
    {TIM2, 1, PA_0}, {TIM2, 2, PA_1}, {TIM2, 3, PA_2}, {TIM2, 4, PA_3},
    {TIM3, 1, PA_6}, {TIM3, 2, PA_7_ALT1}, {TIM3, 3, PB_0_ALT1}, {TIM3, 4, PB_1_ALT1},
};

// ---------------------------------------------------------------------
// DC dimming - a main channel whose PW line feeds its driver's DIM through a
// two-stage RC filter (R 1 kOhm + C 10 uF, twice; the line's pull-down 6.8
// kOhm stays): the driver sees a steady voltage, duty x DC_DIM_MAX_V, and
// drives a steady current - no PWM in the light. The control loop works on
// the DIM voltage above DC_DIM_ZERO_V (where the PT4115's current line
// starts), and keeps the DIM at DC_DIM_FLOOR_V at least while lit: under
// ~0.4 V the PT4115 switches on and off - the light blinks (measured
// 2026-12-06, channel 1: 0.5 V - 159 mA steady, 16 % of the full ~1 A; the
// current line I = 1.09 A x (duty - 0.05), duty = V / DC_DIM_MAX_V).
// ---------------------------------------------------------------------
static const bool MAIN_CHANNEL_DC[MAIN_CHANNEL_COUNT] = {true, false, false, false, false, false, false, false};
// The DIM voltage at duty 1: 3.3 V x 6.8k / (6.8k + 2 x 1k).
#define DC_DIM_MAX_V 2.55f
#define DC_DIM_ZERO_V 0.13f
#define DC_DIM_FLOOR_V 0.5f
// The loop's gain: lower than PWM's - the filter (~60 ms) adds a reading's
// delay to the INA219's averaging.
#define DC_CONTROL_GAIN 0.4f
// The open-string check from this duty up (1.3 V on DIM - well inside the
// PT4115's analog range: a lit string must conduct).
#define DC_OPEN_STRING_MIN_DUTY 0.5f

// External channels 1..4: TIM1 CH1-3, TIM4 CH3 (TIM4 CH1/2 would sit on
// I2C1's PB6/PB7). USART1 (PA9/PA10) is given up - debugging is over SWD.
static const PwmPin EXTERNAL_PWM_PINS[EXTERNAL_CHANNEL_COUNT] = {
    {TIM1, 1, PA_8}, {TIM1, 2, PA_9}, {TIM1, 3, PA_10}, {TIM4, 3, PB_8},
};

// ---------------------------------------------------------------------
// I2C - INA219 x8 on the two hardware buses (a module's A0/A1 jumpers give
// only 0x40 / 0x41 / 0x44 / 0x45), INA226 on a software bus of its own.
// ---------------------------------------------------------------------
#define PIN_I2C1_SCL PB6
#define PIN_I2C1_SDA PB7
#define PIN_I2C2_SCL PB10
#define PIN_I2C2_SDA PB11
#define I2C_CLOCK_HZ 400000

// Main channel N's INA219: its bus (1 or 2) and address - the channels in
// the address order on each bus (wiring.md, the A0 / A1 pads).
static const uint8_t INA219_BUS[MAIN_CHANNEL_COUNT] = {1, 1, 1, 1, 2, 2, 2, 2};
static const uint8_t INA219_ADDRESS[MAIN_CHANNEL_COUNT] = {0x40, 0x41, 0x44, 0x45, 0x40, 0x41, 0x44, 0x45};

// The INA219 module's own shunt (R100).
#define INA219_SHUNT_OHM 0.1f

// INA219 configuration, continuous: 32 V bus range, PGA /8 (+-320 mV - a
// driver's peak current through 0.1 Ohm up to 3.2 A; the LSB stays 10 uV
// whatever the range), shunt and bus 12-bit x 128 samples (68 ms - the
// average current over ~68 PWM periods at 1 kHz).
#define INA219_CONFIG_CONTINUOUS 0x3FFF
// One bus conversion, 9-bit (84 us), shunt averaging kept - triggered in a
// channel's PWM "on" phase to read its LED string's cathode voltage.
#define INA219_CONFIG_BUS_ONE_SHOT 0x387A
#define INA219_BUS_ONE_SHOT_US 84

// The supply - INA226 (WCMCU-226): its shunt in the supply line after the
// fuse and the reverse-polarity diode (IN+ - the supply side, IN- - the
// drivers' side), VBS on IN- - the board's whole current and the drivers'
// VIN. Until the shunt is fitted its pads are bridged: the current reads 0.
#define PIN_SOFT_I2C_SCL PB14
#define PIN_SOFT_I2C_SDA PB15
#define SOFT_I2C_HALF_PERIOD_US 5  // ~100 kHz
#define INA226_ADDRESS 0x40
// Shunt and bus continuous, 1.1 ms conversions, 16 samples.
#define INA226_CONFIG 0x4527
// The supply shunt (Ohm). 10 mOhm: the INA226's +-81.92 mV span - up to
// ~8 A, 0.64 W at 8 A (a 1 W part); the LSB 2.5 uV - 0.25 mA.
#define INA226_SHUNT_OHM 0.010f
#define VIN_READ_INTERVAL_MS 200
// No INA226 answering: power is figured against this supply voltage - the
// highest the board takes - so the limit errs on the safe side (dimmer).
#define VIN_FALLBACK_V 26.0f

// ---------------------------------------------------------------------
// Power and the LED string's voltage
// ---------------------------------------------------------------------
// The PT4115's sense voltage (its shunt between VIN and LED+).
#define DRIVER_SENSE_V 0.1f
// A channel's string voltage is read in its PWM "on" phase - only when the
// phase is long enough for the trigger and the conversion.
#define VSTRING_SAMPLE_MIN_DUTY 0.35f
#define VSTRING_SAMPLE_INTERVAL_MS 5000
// The minimum current that counts as "the string conducts".
#define STRING_CONDUCTS_A 0.005f
// A sampled string voltage under this is no LED string's - a sample taken
// while the driver blinked (its cathode pulled up to the supply through
// Rb while dark) - dropped: a near-zero voltage makes the power read ~0 and
// the loop drive the channel to full (2026-12-06, channel 1 at 100 %).
#define STRING_MIN_V 2.0f

// ---------------------------------------------------------------------
// The control loop (per channel, on every INA219 reading)
// ---------------------------------------------------------------------
#define SENSOR_READ_INTERVAL_MS 70
// The INA219's own offset (tens of uV over 0.1 Ohm - up to ~1 mA, a 1 %
// level of a 3 W string is ~3.6 mA) is learned while the channel is dark:
// its reading after ZERO_SETTLE_MS at duty 0, averaged; a reading over
// ZERO_MAX_A is real current, not the offset.
#define ZERO_SETTLE_MS 500
#define ZERO_MAX_A 0.003f
#define ZERO_AVERAGE 0.1f
// Duty = duty x (1 + gain x (target / measured - 1)), the ratio clamped.
#define CONTROL_GAIN 0.7f
#define CONTROL_RATIO_MIN 0.5f
#define CONTROL_RATIO_MAX 1.5f
// From dark (nothing measurable yet): a PWM channel starts at
// CONTROL_START_DUTY and doubles its duty per reading (1 % in ~5 readings,
// full in ~11); a DC channel steps by CONTROL_DUTY_STEP_UP from its floor.
#define CONTROL_START_DUTY 0.0005f
#define CONTROL_DUTY_STEP_UP 0.01f
// Under this current the measurement is too small to steer by (~10 INA219
// LSBs) - the learned W per duty, or the start from dark.
#define CONTROL_MEASURABLE_A 0.001f
// The duty under which the multiplying step can't move the light.
#define CONTROL_MIN_STEER_DUTY 0.0002f
// Held by the learned W per duty while the measurement is too small: if the
// light stays under this share of the target, the learned value is too
// high (a short pulse the driver barely starts on) - it shrinks by
// CONTROL_LEARNED_DECAY a reading, the duty grows, the channel can't stay
// stuck dark at a tiny duty (2026-12-06: channel 1 held 1.3 %, ~0 mA).
#define CONTROL_LEARNED_MIN_SHARE 0.5f
#define CONTROL_LEARNED_DECAY 0.9f

// ---------------------------------------------------------------------
// Limits and faults
// ---------------------------------------------------------------------
// A configured max above this is refused (a garbled or mistaken frame).
#define MAX_POWER_CEILING_W 100.0f
// Measured above max x (1 + tolerance) for this many readings in a row -
// the channel is switched off (latched).
#define OVER_LIMIT_TOLERANCE 0.10f
// 5, not 3: a reading lags the duty by up to two readings (the INA219's
// averaging) - a start's overshoot got no chance to be pulled back.
#define OVER_LIMIT_READINGS 5
// An INA219 not answering this long - the channel off (latched).
#define SENSOR_FAIL_MS 500
// Duty at least this, current under STRING_CONDUCTS_A this long - an open
// string (latched).
#define OPEN_STRING_MIN_DUTY 0.2f
#define OPEN_STRING_MS 1000
// Duty 0 this long and still current above this - the driver can't be
// switched off (latched; the node reports it, it can't stop it).
#define CURRENT_WITHOUT_PWM_A 0.010f
#define CURRENT_WITHOUT_PWM_MS 1000
// Duty at its top, measured under target x (1 - tolerance) this long - the
// string can't take the target (a warning, the channel keeps running).
#define UNREACHED_DUTY 0.99f
#define UNREACHED_TOLERANCE 0.05f
#define UNREACHED_MS 3000

// ---------------------------------------------------------------------
// Ramp - three tiers per MAIN_TARGET frame (byte 4): INSTANT, FAST, SLOW
// (node command scheme v2). The step is a share of the channel's own max.
// ---------------------------------------------------------------------
#define RAMP_TIER_INSTANT 0
#define RAMP_TIER_FAST 1
#define RAMP_TIER_SLOW 2
#define RAMP_DURATION_FAST_MS 200
#define RAMP_DURATION_SLOW_MS 2000
#define RAMP_STEP_MS 50
#define RAMP_STEPS_FAST (RAMP_DURATION_FAST_MS / RAMP_STEP_MS)
#define RAMP_STEPS_SLOW (RAMP_DURATION_SLOW_MS / RAMP_STEP_MS)

// ---------------------------------------------------------------------
// CAN - 500 kbit/s, IDs 0x320-0x33F reserved for this node type.
// ---------------------------------------------------------------------
#define CAN_BITRATE 500000
// NexusEdge's pulse on the shared bus (the control node's 0x300) - listened
// to only: the green LED blinks with it.
#define CAN_ID_NE_PULSE 0x300
#define CAN_ID_HEARTBEAT 0x320  // node -> NE. Uint32, a free-running counter.
// Main channel N's target power (NE -> node): Float32 W @0, ramp tier @4.
#define CAN_ID_MAIN_TARGET_BASE (CAN_ID_HEARTBEAT + 1)
// Main channel N's measured power (node -> NE): Float32 W @0.
#define CAN_ID_MAIN_ACTUAL_BASE (CAN_ID_HEARTBEAT + 9)
// External channel N's level (NE -> node): Float32 % @0.
#define CAN_ID_EXTERNAL_LEVEL_BASE (CAN_ID_HEARTBEAT + 17)
// A channel's setting (NE -> node): channel @0 (0xFF - every one), field @1,
// Float32 @2. Fields: CONFIG_FIELD_MAX_W, CONFIG_FIELD_CLEAR_FAULT.
#define CAN_ID_CONFIG_SET 0x335
// A channel's setting as stored (node -> NE): channel @0, field @1, Float32
// @2, flags @6 (bit 0 - kept in flash). On start, on change, on request.
#define CAN_ID_CONFIG_REPORT 0x336
// A channel's state (node -> NE, every STATUS_INTERVAL_MS): channel @0,
// ChannelState @1, duty Uint16 @2 (0..10000), current Uint16 mA @4, string
// voltage Uint16 mV @6.
#define CAN_ID_CHANNEL_STATUS 0x337
// The node (node -> NE): supply voltage Float32 @0, latched-fault channel
// mask @4, warning mask @5, flags @6 (bit 0 - INA226 answers, bit 1 -
// settings from flash, bit 2 - started by the watchdog).
#define CAN_ID_NODE_STATUS 0x338
// A request for the settings (NE -> node): channel @0 (0xFF - every one).
#define CAN_ID_CONFIG_GET 0x339
// The board's supply (node -> NE, every STATUS_INTERVAL_MS): current
// Float32 A @0, power Float32 W @4 (NaN - no INA226).
#define CAN_ID_SUPPLY 0x33A

#define CONFIG_FIELD_MAX_W 0
#define CONFIG_FIELD_CLEAR_FAULT 1
#define CONFIG_ALL_CHANNELS 0xFF

#define HEARTBEAT_TX_INTERVAL_MS 1000
#define STATUS_INTERVAL_MS 1000
#define ACTUAL_TX_INTERVAL_MS 500

// ---------------------------------------------------------------------
// Settings in flash (EEPROM emulation - one page, written only on change)
// ---------------------------------------------------------------------
#define SETTINGS_MAGIC 0x4C434E31UL  // "LCN1"
#define SETTINGS_VERSION 1

// ---------------------------------------------------------------------
// Watchdog and LEDs
// ---------------------------------------------------------------------
#define WATCHDOG_TIMEOUT_US 1000000
#define PIN_LED_GREEN PB12  // NexusEdge's pulse
#define PIN_LED_RED PB13    // solid - a latched fault; blinking - a warning
#define LED_GREEN_PULSE_ON_MS 100
#define LED_RED_BLINK_MS 500
// both LEDs on for this long at power-up (each LED and its wiring visibly
// work; the PWM outputs are already at 0, the watchdog not yet started)
#define LED_TEST_MS 2000

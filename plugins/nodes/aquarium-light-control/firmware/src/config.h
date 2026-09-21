// All tunable values live here, same convention as
// `../../control-node/firmware/src/config.h` ("ВСІ часові таймери,
// затримки, частоти та інше ПРОПИШИ В КОНСТАНТИ!", AGENTS_TO_DO.md
// 2026-08-09, kept for every board built since).
//
// UNTESTED on real hardware as of writing (Node Aquarium Light.txt,
// AGENTS_TO_DO.md 2026-08-23 - components not yet ordered/in hand) -
// written against the STM32duino + PlatformIO toolchain, logic reasoned
// through but not yet build/flash-verified. See ../README.md before
// flashing.
#pragma once

// ---------------------------------------------------------------------
// Pin assignments (Blue Pill / STM32F103C8T6) - see ../README.md and
// ../../docs/wiring.md for the full schematic-in-text.
// ---------------------------------------------------------------------

// CAN1 uses fixed hardware pins PA11 (RX) / PA12 (TX) - not configurable.

// I2C1 (PCA9685 + 8x INA226, shared bus) - default I2C1 pins.
#define PIN_I2C1_SCL PB6
#define PIN_I2C1_SDA PB7

// ---------------------------------------------------------------------
// Channel counts.
// ---------------------------------------------------------------------

#define MAIN_CHANNEL_COUNT 8
#define EXTERNAL_CHANNEL_COUNT 4

// ---------------------------------------------------------------------
// CAN bus - arbitration IDs and bus speed.
// ---------------------------------------------------------------------

// Matches control-node/weather-node's own default - see
// ../../docs/wiring.md for the "own segment vs. shared bus" note.
#define CAN_BITRATE 500000

// 0x320-0x33F reserved for this node type (../../docs/wiring.md).
#define CAN_ID_HEARTBEAT 0x320  // node -> Raspberry (TX). Uint32, 4 bytes, free-running counter.
// Main channel N's target power (Raspberry -> node, RX) - CAN_ID_HEARTBEAT + 1 + N, N=0..7.
#define CAN_ID_MAIN_TARGET_BASE (CAN_ID_HEARTBEAT + 1)
// Main channel N's measured power (node -> Raspberry, TX) - CAN_ID_HEARTBEAT + 9 + N, N=0..7.
#define CAN_ID_MAIN_ACTUAL_BASE (CAN_ID_HEARTBEAT + 9)
// External channel N's PWM level (Raspberry -> node, RX) - CAN_ID_HEARTBEAT + 17 + N, N=0..3.
#define CAN_ID_EXTERNAL_LEVEL_BASE (CAN_ID_HEARTBEAT + 17)

// ---------------------------------------------------------------------
// I2C addresses.
// ---------------------------------------------------------------------

// PCA9685 16-channel PWM driver - default address, all address pins low.
#define PCA9685_I2C_ADDRESS 0x40

// PCA9685 channel index for main channel N (0-7) and external channel N
// (8-11) - see ../../docs/wiring.md.
#define PCA9685_MAIN_CHANNEL_BASE 0
#define PCA9685_EXTERNAL_CHANNEL_BASE MAIN_CHANNEL_COUNT

// One INA226 per main channel - 0x40 is taken by the PCA9685 above, so
// these start at 0x44 (see ../../docs/wiring.md's own address-strapping
// note - each module's A0/A1 pins set at assembly time to match this
// exact list).
static const uint8_t INA226_I2C_ADDRESSES[MAIN_CHANNEL_COUNT] = {
    0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4A, 0x4B};

// ---------------------------------------------------------------------
// Timing.
// ---------------------------------------------------------------------

// This node's own heartbeat - same 1Hz convention as control-node/
// weather-node.
#define HEARTBEAT_TX_INTERVAL_MS 1000

// Main channel ramp - THREE selectable speed tiers (node command scheme
// v2, AGENTS_TO_DO.md 2026-09-21), replacing the old single fixed 2s
// ramp: INSTANT (no ramp at all - for Smooth=RAW templates, a genuine
// step change, not a fast ramp), FAST (a few hundred ms - for
// accelerated template test-playback, where a whole simulated day is
// compressed into a handful of real seconds and each per-minute target
// change needs to visibly resolve well inside that window), SLOW (the
// original ~2s ramp - regular natural daily lighting, Smooth=Smooth
// templates). Selected PER CHANNEL, per CAN frame - byte 4 of the
// MAIN_TARGET frame (see can_bus.cpp's own `canBusReceiveTargets`) -
// defaults to SLOW when that byte is absent (a 4-byte float-only frame,
// the old wire format), so any sender that hasn't adopted the new byte
// yet keeps getting exactly the old always-2s behavior.
#define RAMP_TIER_INSTANT 0
#define RAMP_TIER_FAST 1
#define RAMP_TIER_SLOW 2
#define RAMP_DURATION_FAST_MS 200
#define RAMP_DURATION_SLOW_MS 2000
#define RAMP_STEP_MS 50
#define RAMP_STEPS_FAST (RAMP_DURATION_FAST_MS / RAMP_STEP_MS)
#define RAMP_STEPS_SLOW (RAMP_DURATION_SLOW_MS / RAMP_STEP_MS)

// INA226 read + actual-power TX cadence - independent of the ramp step
// rate, no need to sample current faster than this settles.
#define POWER_READ_INTERVAL_MS 500

// PCA9685 PWM resolution (12-bit, fixed by the chip).
#define PCA9685_PWM_MAX 4095

// PCA9685's own internal PWM frequency for LED dimming - a few kHz is
// typical for PT4115-style constant-current drivers and MOSFET gates
// alike, well above flicker-perception range.
#define PCA9685_PWM_FREQUENCY_HZ 1000

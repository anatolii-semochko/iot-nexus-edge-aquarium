// All tunable values live here, same convention as every other node
// this platform has built ("ВСІ часові таймери, затримки, частоти та
// інше ПРОПИШИ В КОНСТАНТИ!", AGENTS_TO_DO.md 2026-08-09).
//
// UNTESTED on real hardware as of writing (components not yet ordered)
// - written against the STM32duino + PlatformIO toolchain, logic
// reasoned through but not yet build/flash-verified. See ../README.md
// before flashing.
#pragma once

// ---------------------------------------------------------------------
// Pin assignments (Blue Pill / STM32F103C8T6) - see ../README.md and
// ../../docs/wiring.md for the full schematic-in-text.
// ---------------------------------------------------------------------

// CAN1 uses fixed hardware pins PA11 (RX) / PA12 (TX) - not configurable.

// I2C1 (SSD1306 OLED) - default I2C1 pins.
#define PIN_I2C1_SCL PB6
#define PIN_I2C1_SDA PB7

#define PIN_BUTTON_1 PA0  // "Auto"/"Mute"
#define PIN_BUTTON_2 PA1  // "Manual"/cycle
#define PIN_BUZZER PA3    // TIM2_CH4-capable, same as control-node's own passive buzzer

// ---------------------------------------------------------------------
// CAN bus - arbitration IDs and bus speed.
// ---------------------------------------------------------------------

// Matches every other node's own default - see ../../docs/wiring.md
// for the "own segment vs. shared bus" note.
#define CAN_BITRATE 500000

// CANopen (CiA 301; iot PLAN_SIMULATION.md stage 6) - the node's objects and
// TPDOs: od.cpp, as node.yaml `canopen` names them. The node-ID (1..127) - one
// per node on the bus, the installation's (-D CANOPEN_NODE_ID=.. per board).
#ifndef CANOPEN_NODE_ID
#define CANOPEN_NODE_ID 11
#endif
// The heartbeat producer time (0x1017), ms - Nexus Edge's consumer time is 3x it.
#define CANOPEN_HEARTBEAT_MS 1000
// The identity (0x1018): no CiA vendor-ID assigned; the product code - the node
// type's ("LCP1"); the revision - the firmware's.
#define CANOPEN_VENDOR_ID 0x00000000UL
#define CANOPEN_PRODUCT_CODE 0x4C435031UL
#define FIRMWARE_REVISION 0x00020000UL  // 2.0 - CANopen (1.x - the node's own frames 0x340 - 0x344)
// The display's text object (0x2011): two lines of 16 characters with a '\n' between - 32 bytes.
#define DISPLAY_TEXT_BYTES 32
// How often the button counters go out (TPDO1 / TPDO2), ms.
#define BUTTON_TPDO_MS 200

// ---------------------------------------------------------------------
// Timing.
// ---------------------------------------------------------------------


// Button debounce - short, same reasoning as control-node's own Mute
// Beeper button (simple momentary switch, not a noisy sensor).
#define BUTTON_DEBOUNCE_MS 30

// A press held longer than this counts as LONG, not SHORT - Button 2
// only (Button 1 has no long-press variant per the spec).
#define BUTTON2_LONG_PRESS_MS 1000

// Idle timeout: if Button 2 hasn't been pressed for this long while in
// Manual mode, the process reverts lighting to Auto automatically -
// lives in the shared process's own config
// (`buttonIdleTimeoutMinutes`, default 5 - AGENTS_TO_DO.md's own Q&A),
// NOT here. This firmware doesn't track idle time at all - it only
// ever reports press events, the process owns the timeout decision.

// Buzzer tone - single frequency is enough here (no multi-stage
// escalation like control-node's own buzzer - this one is a plain
// process-driven on/off signal, tone pattern/timing owned by
// apps/orchestrator/src/soundOutput.ts on the software side).
#define BUZZER_TONE_HZ 2500

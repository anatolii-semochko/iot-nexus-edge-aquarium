# Aquarium Light Control - wiring (text schematic)

STM32F103C8T6 ("Blue Pill") + WCMCU-230 (VP230 chip, same CAN
transceiver as `control-node`/`weather-node` - see those nodes' own
wiring docs for part-choice reasoning). Simplified/text-format, not a
real schematic capture (`Node Aquarium Light.txt`, AGENTS_TO_DO.md
2026-08-23).

Firmware source: `../firmware/` (PlatformIO, STM32duino) - pin
`#define`s below match `../firmware/src/config.h` exactly; if either
changes, update both.

## Why a PCA9685, not native GPIO PWM

12 independent PWM outputs (8 main + 4 external) don't fit on a Blue
Pill's own timer/GPIO budget alongside CAN (PA11/PA12, fixed) and I2C
(PB6/PB7, needed for the INA226 power sensors below) - a Blue Pill has
enough hardware PWM channels in isolation, but not enough that are
simultaneously free of other peripheral conflicts for 12 of them. A
PCA9685 (16-channel I2C PWM driver, the standard solution for exactly
this "many PWM channels, one MCU" problem) uses 12 of its 16 channels
and shares the SAME I2C1 bus as the INA226 sensors below, at its own
fixed-ish address range - no second bus needed, same "share one I2C
bus at different addresses" pattern `weather-node`'s own AHT20+BMP280
pairing already established.

## Blue Pill pinout used

| Blue Pill pin | Function                          | Notes |
|----------------|-----------------------------------|-------|
| PA11           | CAN1 RX                           | fixed hardware pin, not configurable |
| PA12           | CAN1 TX                           | fixed hardware pin, not configurable |
| PB6            | I2C1 SCL (PCA9685 + 8x INA226, shared bus) | |
| PB7            | I2C1 SDA (PCA9685 + 8x INA226, shared bus) | |
| 3.3V / GND     | power (control logic only - the PT4115/LED power rail is separate, high-current) | |

## CAN bus

```
                 +-------------------+
   own segment   |  WCMCU-230/VP230  |
   (see below)   |   CAN transceiver | <--- PA11 (RX) / PA12 (TX)
   <---> |   (3.3V native)   |
                 +-------------------+
```

Wiring to the transceiver module is identical to `control-node`'s own
(`3V3`/`GND`/`TXD`->PA12/`RXD`->PA11/`CANH`+`CANL` to the bus). Own
segment vs. shared bus with `control-node`/`weather-node` is a
per-installation wiring decision, same open question `weather-node`'s
own docs already flag - not settled here either.

CAN bit rate and arbitration IDs: see `../firmware/src/config.h`'s own
`CAN_BITRATE`/`CAN_ID_*` block - reproduced here for reference. Uses
the `0x320`-`0x33F` block:

| CAN ID        | Direction              | Payload |
|---------------|-------------------------|---------|
| 0x320         | node -> Raspberry (TX)  | Uint32, 4 bytes - free-running heartbeat counter |
| 0x321-0x328   | Raspberry -> node (RX)  | Float32 (bytes 0-3) - main channel N's target power (Watts) - PLUS optional byte 4 (node command scheme v2, AGENTS_TO_DO.md 2026-09-21) - ramp tier: `0`=INSTANT, `1`=FAST, `2`=SLOW (default when byte 4 is absent - see "Ramp behavior" below). 4 or 5 bytes, one ID per channel (N=0..7) |
| 0x329-0x330   | node -> Raspberry (TX)  | Float32, 4 bytes - main channel N's measured power (Watts, INA226), one ID per channel |
| 0x331-0x334   | Raspberry -> node (RX)  | Float32, 4 bytes - external channel N's PWM level (0-100%), one ID per channel (N=0..3) |

## PCA9685 (12 of 16 channels used)

```
Blue Pill PB6 (SCL) ---- PCA9685 SCL ---- INA226 x8 SCL (same bus)
Blue Pill PB7 (SDA) ---- PCA9685 SDA ---- INA226 x8 SDA (same bus)
Blue Pill 3.3V      ---- PCA9685 VCC (logic)
Blue Pill GND       ---- PCA9685 GND
                         PCA9685 V+  ---- separate LED-driver-side supply (module-dependent, check datasheet)
```

I2C address: `0x40` (default, all address pins low) -
`config.h`'s `PCA9685_I2C_ADDRESS`. Channels 0-7 -> the 8 PT4115
modules' PWM dimming input (main channels). Channels 8-11 -> the 4
external channels' own PWM/MOSFET gate drive.

## INA226 x8 (one per main channel)

```
Blue Pill PB6 (SCL) ---- INA226 #0..#7 SCL (shared bus)
Blue Pill PB7 (SDA) ---- INA226 #0..#7 SDA (shared bus)
Blue Pill 3.3V      ---- INA226 #0..#7 VCC
Blue Pill GND       ---- INA226 #0..#7 GND
                         INA226 IN+/IN- ---- 0.1 Ohm (or module's own)
                         shunt resistor, in series with that
                         channel's PT4115 output
```

8 unique I2C addresses via each module's own A0/A1 address-select pins
(INA226 supports 16 addresses, `0x40`-`0x4F` - `0x40` is taken by the
PCA9685 above, so this node's own INA226s use `0x44`-`0x4B`,
`config.h`'s `INA226_I2C_ADDRESSES` array) - strap each module's A0/A1
pins per its own datasheet's address table before assembly.

## PT4115 x8 (main channels)

```
PCA9685 channel N (0-7) ---- PT4115 module N's PWM dimming input
INA226 #N's shunt        ---- in series with PT4115 module N's output,
                              between the driver and its LED string
```

Target hardware: PT4115 8-Channel Constant Current LED Driver Module -
see the module's own datasheet for its PWM dimming frequency/duty
convention (firmware maps 0-100% target power, scaled by each
channel's own configured max power, to a 0-4095 PCA9685 duty value -
see `../firmware/src/main.cpp`'s own ramp logic).

## External channels x4 (design lighting)

```
PCA9685 channel N (8-11) ---- direct PWM/MOSFET gate drive for
                              external channel N (no LED driver
                              module, no current sensing)
```

## Ramp behavior

Node command scheme v2 (AGENTS_TO_DO.md 2026-09-21) - corrects the
original spec's own assumption ("STM32 does not change power
instantly, only smoothly ramped, a few seconds delay") into an
explicit, per-command-selectable THREE-tier contract, replacing the
original single fixed ramp:

| Tier | Byte 4 value | Duration | Used for |
|------|--------------|----------|----------|
| INSTANT | `0` | none - a genuine step change | `Smooth=RAW` templates - the UI's own step-function chart should match physical reality |
| FAST | `1` | `RAMP_DURATION_FAST_MS` (`config.h`, 200ms) | Accelerated template test-playback (Control/Day Curves/Day Profiles/Spectrum Profiles "Test" buttons) - a whole simulated day compressed into a handful of real seconds needs each per-minute target change to visibly resolve well inside that window |
| SLOW | `2` | `RAMP_DURATION_SLOW_MS` (`config.h`, 2000ms - unchanged from the original single-tier design) | `Smooth=Smooth` templates - regular natural daily lighting |

Selected PER CHANNEL, per CAN frame - byte 4 of that channel's own
0x321-0x328 target frame (table above). Byte 4 is OPTIONAL - a sender
that only sends the original 4-byte float payload gets SLOW (the old
always-2s behavior), so this is backward compatible with anything
still using the v1 wire format. All three tiers share the same
`RAMP_STEP_MS` (50ms) tick cadence - only the per-tick step size (and,
for INSTANT, whether a ramp happens at all) differs; see
`../firmware/src/main.cpp`'s own ramp loop and `config.h`'s own
`RAMP_TIER_*`/`RAMP_DURATION_*_MS` block.

External channels change instantly, no ramp in firmware ("плавні
зміни будуть реалізовуватися виключно на рівні процесу" - the spec's
own words - any smoothing for external channels is the process's job,
not firmware's) - unaffected by the v2 scheme above, which only
applies to main channels.

**Status (2026-09-21):** firmware source updated for the v2 scheme,
NOT build/flash-verified - no physical node assembled yet (components
still on order), same "written, reasoned through, untested" status as
the rest of this firmware. The Raspberry-side sender (device-service's
CAN encode path / the process's own target-write call) also needs to
start emitting the 5-byte frame shape to actually select a tier - see
AGENTS_TO_DO.md's own Test/Stop feature roadmap for that work.

## Display text over CAN - NOT YET DESIGNED

`aquarium-light-control-panel`'s own `display` Device (String value,
can exceed one CAN frame's 8-byte payload) has no multi-frame CAN
scheme defined yet - out of scope for this pass (both nodes stay
`backend: virtual` until real hardware exists, so nothing here actually
needs it working over CAN today). See that node's own docs for the
placeholder CAN ID reserved for it.

## Power

High-current LED driver rail (PT4115 modules' own V+ input, and
whatever powers the PCA9685's V+ if it's driving MOSFETs directly for
the external channels) is separate from the STM32/PCA9685/INA226 logic
supply - size and wire per the actual LED string wattage, not covered
here.

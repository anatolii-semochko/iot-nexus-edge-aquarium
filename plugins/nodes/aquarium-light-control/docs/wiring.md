# Aquarium Light Control - wiring

The perfboard prototype (2026-12-02): a Blue Pill (STM32F103C8T6), an
8-channel and a 4-channel PT4115 constant-current driver module, 8 x INA219
(one per main channel), 1 x INA226 (WCMCU-226, the supply - voltage and the
board's whole current), a
WCMCU-230 (SN65HVD230) CAN transceiver. Supply 12-24 V (the prototype runs
on 12 V).

Firmware: `../firmware/` (PlatformIO, STM32duino). The pins below are
`../firmware/src/config.h`'s - change both together.

## Pins (Blue Pill)

| Pin | To | Note |
|---|---|---|
| PA11 / PA12 | WCMCU-230 RXD / TXD | CAN1, fixed |
| PB6 / PB7 | I2C1 SCL / SDA - INA219 of main channels 1-4 | 400 kHz |
| PB10 / PB11 | I2C2 SCL / SDA - INA219 of main channels 5-8 | 400 kHz |
| PB14 / PB15 | software I2C SCL / SDA - INA226 (the supply) | ~100 kHz |
| PA0, PA1, PA2, PA3 | 8-ch driver PW1-PW4 (main 1-4) | TIM2 CH1-4 |
| PA6, PA7, PB0, PB1 | 8-ch driver PW5-PW8 (main 5-8) | TIM3 CH1-4 |
| PA8, PA9, PA10 | 4-ch driver PW1-PW3 (external 1-3) | TIM1 CH1-3 |
| PB8 | 4-ch driver PW4 (external 4) | TIM4 CH3 |
| PB12 | green LED via 1 kOhm to GND | NexusEdge's pulse |
| PB13 | red LED via 1 kOhm to GND | solid - a fault; blinking - a warning |
| PA13 / PA14, NRST | SWD (ST-Link) | flashing, debugging |
| 5V, GND | the 5 V buck's output | the Blue Pill's LDO makes 3.3 V |
| 3.3 | every module's VCC | INA219 x8, INA226, WCMCU-230 |

Free: PB3, PB4, PB5, PB9, PA4, PA5, PA15, PC14, PC15. USART1 (PA9 / PA10)
carries PWM - debugging is over SWD only.

**Every PW line has a 10 kOhm pull-down to GND.** A PT4115's DIM input
left floating means full brightness: while the Blue Pill resets, is
flashed or isn't fitted, the pull-downs keep the LEDs dark. Check with a
meter before the first power-up: a PW line reads 0 V with the Blue Pill out.

## Module by module

Each module's pins, as printed on it, and where they go. The drawings:
`schematics/power.svg` (the supply) and `schematics/channel.svg` (one main
channel).

### 8-channel driver (PT4115 x 8, main channels 1-8)

| Module pin | To | Note |
|---|---|---|
| VCC (all 4 JST) | the VIN rail - after the INA226's IN- | **12-24 V, the drivers' supply - not logic** (its 47 uF / 35 V sits at every JST). Feed all four: a JST carries two channels |
| GND (all 4 JST) | GND | |
| PW1 / PW2 | PA0 / PA1 | each PW: 10 kOhm to GND |
| PW3 / PW4 | PA2 / PA3 | |
| PW5 / PW6 | PA6 / PA7 | |
| PW7 / PW8 | PB0 / PB1 | |
| JP1 LEDn+ | string n's anode | the pairs' order - the module's print; LEDn+ shows ~0.2 Ohm to VCC (the sense resistor). Rb 10 kOhm from the anode to string n's cathode (see "A main channel") |
| JP1 LEDn- | INA219 n's VIN- | |

### 4-channel driver (PT4115 x 4, external channels 1-4)

| Module pin | To | Note |
|---|---|---|
| VCC (both JST) | the VIN rail | as on the 8-channel module - the supply, feed both |
| GND (both JST) | GND | |
| PW1 / PW2 | PA8 / PA9 | each PW: 10 kOhm to GND |
| PW3 / PW4 | PA10 / PB8 | |
| JP3 LEDn+ | external LED n's anode | through its series resistor (see External channels) |
| JP3 LEDn- | external LED n's cathode | |

### INA219 x 8 (one per main channel)

| Module pin | Channels 1-4 | Channels 5-8 |
|---|---|---|
| VCC | Blue Pill 3.3 | Blue Pill 3.3 |
| GND | GND | GND |
| SCL | PB6 (I2C1) | PB10 (I2C2) |
| SDA | PB7 (I2C1) | PB11 (I2C2) |
| VIN+ | string n's cathode | string n's cathode |
| VIN- | driver n's LED- (JP1) | driver n's LED- (JP1) |

| Channel | Address | A0 pad | A1 pad |
|---|---|---|---|
| 1 and 5 | 0x40 | open | open |
| 2 and 6 | 0x41 | bridged | open |
| 3 and 7 | 0x44 | open | bridged |
| 4 and 8 | 0x45 | bridged | bridged |

`INA219_ADDRESS` in `firmware/src/config.h` follows this table. After
assembly, check it: drive each channel alone and see that only its own
INA219 reads a current (a module in another channel's socket - its string
counts as open, F_OPEN).

A bridged pad ties the pin to VCC. Every module brings its own SCL / SDA
pull-ups - four of them in parallel on a bus still suit 400 kHz.

### INA226 (WCMCU-226, the supply)

| Module pin | To | Note |
|---|---|---|
| VCC | Blue Pill 3.3 | |
| GND | GND | |
| SCL / SDA | PB14 / PB15 | the software bus, the INA226 alone on it |
| ALE | not connected | |
| IN+ | the supply side (after the TVS) | |
| IN- | the VIN rail (the drivers' side) | |
| VBS | IN- | a wire on the module: VBS isn't joined to IN- by itself |

Address 0x40 - the module's A0 / A1 at GND (check its pads).

### WCMCU-230 (SN65HVD230, CAN)

| Module pin | To | Note |
|---|---|---|
| 3V3 | Blue Pill 3.3 | |
| GND | GND | |
| CTX | PA12 (CAN1 TX) | printed TXD on some boards |
| CRX | PA11 (CAN1 RX) | printed RXD on some boards |
| CANH / CANL | the bus | the 120 Ohm terminator - see CAN |

### 5 V buck

| Module pin | To |
|---|---|
| IN+ | the VIN rail |
| IN- | GND |
| OUT+ | Blue Pill 5V (+ 22-47 uF and 100 nF to GND) |
| OUT- | GND |

### LEDs and SWD

| From | To |
|---|---|
| PB12 | 1 kOhm -> green LED's anode, its cathode to GND |
| PB13 | 1 kOhm -> red LED's anode, its cathode to GND |
| Blue Pill SWD header: DIO / CLK / GND | ST-Link SWDIO / SWCLK / GND |
| Blue Pill SWD header: 3.3 | ST-Link 3.3 - only with the board's supply off |

## Power

![The supply](schematics/power.svg)

```
supply 12-24 V -> fuse -> reverse-polarity (Schottky / P-MOSFET) -> TVS
  -> INA226 IN+ -> supply shunt -> INA226 IN- (+ VBS)
  -> 470 uF / 35 V + 100 nF -> VIN of both driver modules
                            -> 5 V buck (JW6GJ, fixed 5 V) -> 22-47 uF + 100 nF -> Blue Pill 5V
```

- The supply shunt carries the board's whole current - its voltage gives
  the current, VBS (on the drivers' side) the voltage the strings get.
  `config.h` `INA226_SHUNT_OHM` must match the fitted part (10 mOhm by
  default: up to ~8 A in the INA226's +-81.92 mV span, 0.64 W at 8 A - a
  1 W part, 2512). Until the shunt is fitted its pads are bridged - the
  current reads 0, the voltage stays right.

- Set the buck's output (the pads on its back) to 5 V and check it with
  a meter before the Blue Pill goes on. The JW6GJ takes up to 24 V - for a
  12-24 V board the next revision needs a buck rated 36 V or more.
- Never feed the board and USB / the ST-Link's 3.3 V at once.

## A main channel

![A main channel](schematics/channel.svg)

```
driver LED+ ---- LED string anode ... cathode ---- INA219 VIN+
             |                         |           INA219 VIN- ---- driver LED-
             +---------- Rb -----------+
```

**Rb across every string, 10 kOhm** (4.7-22 kOhm, 0.125 W), anode to
cathode. A string that's off still glows faintly: tens of microamps leak
through it - the INA219's input and the driver's switch, off - and a
modern LED lights on that. Rb takes the leak past the string and keeps its
voltage far under the LEDs' threshold (100 uA x 10 kOhm = 1 V, while a red
string starts to glow at ~1.5 V, a white or blue LED at 2-2.5 V each).
Checked on the prototype: 330 Ohm put the glow out. Don't go that low for
good: a lit string of ~9 V would put ~27 mA (0.25 W) through it, the
INA219 counts that in (its shunt is in the same wire) and the driver's
regulated current loses it. 10 kOhm takes ~0.9 mA, ~8 mW. Still a glow
with 10 kOhm: measure the dark string's voltage - over ~1 V, take 4.7 kOhm.

The INA219 sits in the **LED- wire**: the string's current flows through
its shunt, and its bus voltage (measured from GND) is the string's
cathode. The cathode isn't at GND - the driver's inductor sits under it -
so the string's own voltage is figured: supply (INA226) - 0.1 V (the
driver's sense) - cathode - the current x 0.1 Ohm (the INA219's shunt).
The firmware reads the cathode inside the PWM "on" phase (one 84 us
conversion triggered at the period's start) - at a duty of 35 % or more;
below that it keeps the last value. Before the first reading it counts the
string as the whole supply - power overstated, the limit errs dim.

INA219 addresses (the module's A0 / A1 jumpers): 0x40, 0x41, 0x44, 0x45 on
each bus. The module's R100 shunt stays (+-320 mV range - up to 3.2 A).

The driver's own sense resistor sets the peak current: `R200` - 0.5 A,
`R100` - 1 A, `R300` - 0.33 A (I = 0.1 V / R). PWM limits the average,
not the peak - choose the sense resistor for the luminaire.

## External channels

Plain PWM on the 4-channel driver, no sensing. A LED with a series
resistor behind a constant-current driver works when the resistor keeps
the current under the driver's set point at the highest supply - the
driver then sits fully on and acts as a switch:
R = (Vsupply - Vf) / I. A shorted or too small resistor gets the
driver's full current (`R100` - 1 A).

## CAN

WCMCU-230: see Module by module (CTX -> PA12, CRX -> PA11). Its
120 Ohm terminator stays only when the node is at one end of the bus.

500 kbit/s, CANopen (CiA 301) since firmware 2.0 (2026-12-21, iot
PLAN_SIMULATION.md) - the node-ID `CANOPEN_NODE_ID` (`config.h`, 10 by
default; one per node on the bus, `-D CANOPEN_NODE_ID=..` per board); its
object dictionary - `../node.yaml` `canopen` (the firmware's `src/od.cpp`,
checked against it by `firmware/test/host/run.sh`):

| COB-ID | Direction | What |
|---|---|---|
| 0x000 | NE -> node | NMT: start (0x01), stop (0x02), pre-operational (0x80), reset (0x81 / 0x82 - the boot-up again) |
| 0x700 + node-ID | node -> NE | the boot-up (0x00) at start, then the heartbeat: the NMT state (0x7F pre-operational, 0x05 operational, 0x04 stopped) every 0x1017 ms (1000) - the node's liveness |
| 0x600 / 0x580 + node-ID | NE <-> node | SDO (expedited): the targets (0x2100), the external levels (0x2104), the max powers (0x2105 - kept in flash, 0x2106 - as stored), clear the faults (0x210A), the rest read |
| 0x180 + node-ID | node -> NE | TPDO1: main channels 0-3's measured power, UNSIGNED16 0.01 W, every 500 ms |
| 0x280 + node-ID | node -> NE | TPDO2: main channels 4-7's, the same |
| 0x380 + node-ID | node -> NE | TPDO3: the 8 channels' states (UNSIGNED8), every 1 s |
| 0x480 + node-ID | node -> NE | TPDO4: the drivers' supply (UNSIGNED16 0.01 V), the latched-fault mask, the warning mask, every 1 s |

PDOs flow in the Operational state only - the bus's NMT master (Nexus Edge's
device-service) starts the node. The green LED blinks on each CANopen frame
for the node (Nexus Edge talking to it). The node's own frames of firmware
1.x (0x320 - 0x33A) are gone.

Channel states: 0 off, 1 on, 2 no max stored (kept off), 3 the target over
the max (held at the max), 4 warning - full duty and still under the
target (the string can't take it: too little supply, a dying LED). Latched
- the channel off until a "clear the fault" or a restart: 10 its INA219
silent, 11 measured over the max (+10 %, 3 readings), 12 open string (duty
but no current), 13 current with the duty at 0 (the driver can't be
switched off - reported, the node can't stop it).

## The max power - kept in the node

Each main channel's max power lives in the node's flash - the one source of
truth. NexusEdge writes it (0x2105) and reads it (0x2106) over SDO; the node
holds every channel under it whatever target arrives, steering the duty by
the measured power. A channel without a stored max stays off.

## Assembly order

1. Power only: the buck at 5 V, the polarity and the fuse checked; every
   driver JST's VCC at the supply voltage; the PW lines at 0 V.
2. Blue Pill: flash over SWD; both LEDs light for 2 s at start.
3. CAN: the boot-up and the heartbeat (0x700 + node-ID) seen on the bus.
4. INA226: TPDO4 / 0x2107 shows the supply voltage, 0x210B bit 0 its flag;
   0x210C - the current (0 while the shunt's pads are bridged).
5. INA219s, one bus at a time: no channel in fault 10.
6. One main channel with its string: set its max, a small target, compare
   the current with a meter in series; then the rest.
7. Every channel at 0: no string glows (the Rb resistors).

## The drawings

`schematics/*.py` - schemdraw 0.19 (`pip install schemdraw==0.19`);
`python power.py` / `python channel.py` / `python channel_dc.py` (channel
1, DC dimming) / `python channel_buck.py` (the next board's driver,
[`next-board.md`](next-board.md)) rewrite the SVG beside the script
(an argument ending in `.png` renders a PNG instead). Change a drawing
together with this file.

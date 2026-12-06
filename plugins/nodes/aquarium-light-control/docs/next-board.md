# The next light board - a custom constant-current driver per channel

The perfboard prototype (Blue Pill + PT4115 modules + INA219 per channel,
[`wiring.md`](wiring.md)) works: CAN, the measurement, the limits and
faults, the firmware's closed loop. Its drivers are what limits it. This
page keeps what the prototype showed (2026-12-06) and the proposal for
the next board.

## Requirements

- Supply 12-24 V; up to 20-30 W per channel; 8 main channels.
- Any power the program asks for, 1 % of the channel's max included, as a
  **steady (DC) current** - no visible flicker at any level.
- A universal board: the drivers sized with margin, the luminaires
  usually much smaller (e.g. 3 W on a 30 W channel). No shunt changes per
  luminaire.
- An output error up to 5 % is fine (nobody sees it); the firmware's
  outer loop holds the rest.
- No linear regulation of the LED current: at 100-150 W per luminaire the
  heat is not acceptable - switching converters only.

## What the PT4115 prototype showed

The modules' shunts give ~1 A per channel (the margin the board needs).

| Mode | Result | Limit |
|---|---|---|
| PWM 1 kHz, closed loop (INA219) | exact from ~1 % of a 3 W string up | pulses under ~13 us give no light (1.3 % - ~0 mA) |
| PWM + pulse density (firmware, min pulse 25 us) | 0.03 W on a 1 W channel within 7 % | under ~0.5 % duty the pulses repeat below ~200 Hz - visible flicker (1 % of 1 W: ~40 Hz) |
| PWM + random period (+-12 %) | the INA219 reading steady | a fixed period beat against the INA219's 532 us samples: 21-27 mA at a fixed 3 % - the loop chased it, the light pulsed |
| DC on DIM (RC filter, [`channel_dc.svg`](schematics/channel_dc.svg), channel 1) | steady current, linear: I = 1.09 A x (duty - 0.05) | under ~0.4 V on DIM the driver blinks: the floor 0.5 V = 16 % of 1 A (~1.4 W on a 9 V string) |

The PT4115 is a hysteretic buck: its analog range ends near 0.3 V on DIM
(~7 % of its current), and short PWM pulses don't start it. With the
margin shunts, low levels exist only as sparse pulses. **The fix is the
driver, not the firmware.**

Other findings worth keeping:

- A string voltage sampled while a driver blinks reads near 0 V (the
  cathode pulled up through Rb) - the power then reads ~0 and the loop
  drives the channel to full. The firmware drops samples under 2 V; the
  next board measures the string voltage directly (below).
- The INA219's own offset (up to ~1 mA over 0.1 Ohm) matters at 1 %: the
  firmware learns it while the channel is dark (auto-zero).
- A PT4115's DIM is pulled up inside (~200 kOhm to its 5 V): every PW line
  needs a pull-down (6.8 kOhm here) or the channel lights at power-up,
  before the MCU drives the pin.

## The proposal - a synchronous buck turned into a current source

![One channel](schematics/channel_buck.svg)

Per channel ([`channel_buck.py`](schematics/channel_buck.py)):

- **U1 LMR33640ADDA** - synchronous buck, 3.8-36 V in, 4 A, 400 kHz,
  HSOIC-8 with PowerPAD. PFM with diode emulation at light load: it holds
  a few mA as well as 4 A. FB reference 1 V.
- **L1 15 uH** (Isat >= 5 A), **C4, C5 2 x 22 uF** - the output filter: the
  LEDs get DC, no pulses.
- **Rs 0.05 Ohm, 2 W, 1 %** in the LED- wire (Kelvin taps), to power GND.
- **U2 LT1013** (DIP-8, both halves): U2A amplifies the shunt x15
  (0.75 V/A); U2B integrates ISENSE - VSET (PI: 10k + 22 nF) and, through
  1k + D1 1N4148, lifts FB above 1 V when the current is over the set
  point - the buck lowers it. The analog loop holds the current against
  any supply or string-voltage change at once.
- **VSET** - the Blue Pill's PWM (2 kHz) through two RC stages (4.7k /
  2.2 uF twice): ripple ~0.2 mV, a step settles in ~50 ms. No DAC: the
  firmware's outer loop trims VSET from the measured current, so the
  filter's offset and nonlinearity don't matter.
- **EN** from a GPIO with a 100k pull-down: an MCU in reset or not flashed
  means a dark channel. A target of 0 is EN = 0 too: VSET = 0 alone leaves
  ~0.4 mA (U2's offset) - a faint glow.
- **R1 / R2 (100k / 4.3k)** - the voltage limit: no LEDs, VOUT stays at
  ~24 V. A buck can't go above its input anyway; plug a luminaire only on
  a channel with EN = 0 (C4, C5 charged at VOUT would kick the LEDs).
- **Measurement** - ISENSE and VOUT / 9.3 (100k / 12k) to an ADC: the
  current and the string voltage at any level, no phase-timed sampling.

The two loops: the analog one is fast (supply and LED voltage changes,
microseconds to milliseconds); the firmware's is slow (70 ms readings) and
only trims the set point - the firmware never has to "correct deviations
at once".

### Limits to keep in mind

- The string voltage up to ~VIN - 2 V: ~10 V on 12 V, ~21 V on 24 V.
- 30 W on a 9 V string is 3.3 A - the 4 A part covers 12 V supplies; on
  24 V a 20 V string takes 1.5 A.
- Heat: 92-95 % efficiency - 1.5-2.5 W per channel at full power, copper
  pours (no heatsinks).
- The low end: U2's offset (LT1013 up to 300 uV at 25 C) over 0.05 Ohm is
  ~6 mA before the auto-zero; after it, the drift (~0.4 uV/C) - 1 % of a
  20 W / 20 V channel (10 mA, 0.5 mV on Rs) stays within 5 %.

### To check before the layout

- The LMR33640's FB absolute maximum (U2 runs on 5 V: FB can see ~3 V
  through D1) - add a clamp if the datasheet needs one.
- The loop values (10k / 22 nF, the 1k into D1) - a starting point, tuned
  on the bench with a real string.
- The LMR33640 pinout and the layout rules (the SW node, the input
  capacitors close to VIN / PGND) - from its datasheet.

## Parts - through-hole where it makes sense

- INA219 / INA226 come only in SMD packages. The DIP route: **LT1013**
  (DIP-8; the input range includes ground on a single supply - the
  low-side shunt works; OPA2277 is more precise but its inputs don't reach
  ground on one supply) and **MCP3208** (DIP-16: 8 channels, 12-bit, SPI) -
  two of them for the 8 currents and the 8 string voltages, or the Blue
  Pill's own ADC if the pins allow.
- The shunts - through-hole 0.05 Ohm / 2 W metal-element resistors,
  soldered on the board, Kelvin taps to U2A.
- Switching converters in DIP / TO-220 (LM2576 / LM2596) are not an
  option at 3-4 A: a bipolar switch with ~1.2 V across it - ~3 W per
  channel. HSOIC-8 solders by hand; the PowerPAD through a via from the
  back or with hot air.
- A higher input margin: **TPS54560B** (60 V, 5 A, non-synchronous - an
  external Schottky, Eco-mode pulse skipping at light load).

## The firmware for it

What carries over from the prototype: the CAN frames, the max power kept
in flash, the faults, the ramp, the auto-zero, the outer loop on the
measured power. What changes: the output - VSET (PWM 2 kHz, no pulse
density, no period jitter needed: the current is DC) and EN per channel;
the measurement - the ADC (ISENSE, VOUT) instead of the INA219s; the
string voltage read at any level.

## Sources

- [TI LMR33640](https://www.ti.com/product/LMR33640) ·
  [datasheet](https://www.ti.com/document-viewer/LMR33640/datasheet)
- [TI TPS54560B](https://ti.com/product/tps54560b)
- [TI LT1013](https://www.ti.com/product/lt1013) ·
  [datasheet](https://ti.com/document-viewer/LT1013/datasheet)
- [TI OPA2277](https://www.ti.com/product/opa2277)
- [Microchip MCP3208 datasheet](https://www.microchip.com/content/dam/mchp/documents/APID/ProductDocuments/DataSheets/21298e.pdf)
- [PT4115E datasheet](https://shop-archive.boxtec.ch/pub/diverse/PT4115E.pdf)
- The prototype's measurements - the light node's bench runs of
  2026-12-06 (iot `AGENTS_TO_DO.md`, archived with this section).

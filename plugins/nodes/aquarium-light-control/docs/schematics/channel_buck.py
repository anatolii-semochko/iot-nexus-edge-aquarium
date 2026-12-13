# One main channel of a next aquarium light node (a proposal, 2026-12-06):
# a synchronous buck (LMR33640, 4 A, 36 V in) turned into a constant-current
# source - a low-side shunt, an analog current loop (LT1013: sense amp +
# error integrator into FB through a diode), the set point from the Blue
# Pill's PWM through a two-stage RC; the MCU trims it from the measured
# current (outer loop). True DC in the LEDs from ~1 % to 100 %.
# Usage: python channel_buck.py [out.svg | out.png]
import os
import sys
import schemdraw
import schemdraw.elements as elm

here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'channel_buck.svg')

d = schemdraw.Drawing(show=False)
d.config(fontsize=10, unit=2.5, lw=1.3)


def wire(*pts):
    for a, b in zip(pts, pts[1:]):
        d.add(elm.Line().endpoints(a, b))


def dot(p):
    d.add(elm.Dot().at(p))


def gnd(p):
    d.add(elm.Ground().at(p))


def frame(x1, y1, x2, y2, ls='-', lw=1.3):
    for a, b in (((x1, y1), (x2, y1)), ((x2, y1), (x2, y2)), ((x2, y2), (x1, y2)), ((x1, y2), (x1, y1))):
        d.add(elm.Line().endpoints(a, b).linestyle(ls).linewidth(lw))


def text(p, s, **kw):
    d.add(elm.Label().at(p).label(s, **kw))


RAIL = 14
# --- supply ----------------------------------------------------------------
d.add(elm.Dot(open=True).at((-3, RAIL)).label('VIN 12-24 V', loc='left'))
wire((-3, RAIL), (5, RAIL))
d.add(elm.Capacitor(polar=True).endpoints((-1.5, RAIL), (-1.5, 11)).label('C1\n100 µF\n35 V', loc='bottom'))
gnd((-1.5, 11)); dot((-1.5, RAIL))
d.add(elm.Capacitor().endpoints((0.8, RAIL), (0.8, 11)).label('C2, C3\n2 x 10 µF\n50 V X7R', loc='bottom'))
gnd((0.8, 11)); dot((0.8, RAIL))

# --- LMR33640 ------------------------------------------------------------
frame(3.5, 6.5, 8.5, 12)
text((6, 9.6), 'U1\nLMR33640ADDA', fontsize=11)
text((6, 8.4), 'sync buck 4 A, 400 kHz\nHSOIC-8 (PowerPAD)', fontsize=7)
wire((5, 12), (5, RAIL)); text((5, 11.6), 'VIN', fontsize=7)
# EN (left)
wire((3.5, 11), (1.5, 11 - 0.0)); text((3.95, 11), 'EN', fontsize=7)
d.add(elm.Dot(open=True).at((-3, 8.8)).label('ENn (Blue Pill GPIO)', loc='left'))
wire((-3, 8.8), (1.5, 8.8), (1.5, 11))
d.add(elm.Resistor().endpoints((1.5, 8.8), (1.5, 6.3)).label('100k', loc='bottom'))
gnd((1.5, 6.3)); dot((1.5, 8.8))
# VCC (left)
wire((3.5, 7.5), (2.8, 7.5)); text((4.0, 7.5), 'VCC', fontsize=7)
d.add(elm.Capacitor().endpoints((2.8, 7.5), (2.8, 5.6)).label('1 µF', loc='bottom'))
gnd((2.8, 5.6))
# PGND (bottom)
wire((6, 6.5), (6, 5.6)); gnd((6, 5.6)); text((6, 6.85), 'GND / pad', fontsize=7)
# BOOT, SW (right)
wire((8.5, 11.2), (9.6, 11.2)); text((8.0, 11.2), 'BOOT', fontsize=7)
wire((8.5, 10.2), (10.8, 10.2)); text((8.1, 10.2), 'SW', fontsize=7)
d.add(elm.Capacitor().endpoints((9.6, 11.2), (9.6, 10.2)).label('100 nF', loc='top'))
dot((9.6, 10.2))
# FB (right)
wire((8.5, 7.5), (12.5, 7.5)); text((8.1, 7.5), 'FB', fontsize=7)

# --- output: L, C_out --------------------------------------------------------
d.add(elm.Inductor2(loops=3).endpoints((10.8, 10.2), (14.5, 10.2))
      .label('L1 15 µH\nIsat ≥ 5 A', loc='top'))
wire((14.5, 10.2), (21, 10.2))
text((14.6, 10.75), 'VOUT', fontsize=8)
d.add(elm.Capacitor().endpoints((17, 10.2), (17, 8.3)).label('C4, C5\n2 x 22 µF\n35 V X7R', loc='bottom'))
gnd((17, 8.3)); dot((17, 10.2))

# CV limit divider VOUT -> FB (no LEDs / open string: VOUT held at ~24 V)
d.add(elm.Resistor().endpoints((15, 10.2), (15, 7.5)).label('R1\n100k', loc='bottom'))
dot((15, 10.2)); dot((15, 7.5))
d.add(elm.Resistor().endpoints((15, 7.5), (15, 5.2)).label('R2\n4.3k', loc='bottom'))
gnd((15, 5.2))
wire((12.5, 7.5), (15, 7.5))

# --- LED string and shunt ---------------------------------------------------
d.add(elm.Dot(open=True).at((21, 10.2)).label('LED+', loc='right'))
d.add(elm.LED().endpoints((21, 10.2), (21, 7.5)))
d.add(elm.LED().endpoints((21, 7.5), (21, 4.8)))
text((23.2, 7.4), 'LED string\nup to VIN - 2 V\n20-30 W', fontsize=8)
d.add(elm.Dot(open=True).at((21, 4.8)).label('LED-', loc='right'))
wire((21, 4.8), (21, 3.5)); dot((21, 3.5))
d.add(elm.ResistorIEC().endpoints((21, 3.5), (21, 0.5))
      .label('Rs 0.05 Ω\n2 W, 1 %\nKelvin taps', loc='bottom'))
gnd((21, 0.5))

# --- U2A: sense amp, non-inverting, G = 15 ---------------------------------
ua = d.add(elm.Opamp(leads=True).right().flip().at((13, -1.0)).anchor('in1'))
text((14.4, 1.3), 'U2A ½ LT1013', fontsize=8)
d.add(elm.Resistor().endpoints((21, 3.5), (18.5, 3.5)).label('1k', loc='top'))
wire((18.5, 3.5), (12.2, 3.5), (12.2, ua.in2[1]), ua.in2)
B = (12.6, -1.8)
wire(ua.in1, (12.6, ua.in1[1]), B); dot(B)
d.add(elm.Resistor().endpoints(B, (12.6, -4.0)).label('1k', loc='bottom'))
gnd((12.6, -4.0))
d.add(elm.Resistor().endpoints(B, (17.0, -1.8)).label('14k', loc='bottom'))
ISENSE = (17.0, ua.out[1])
wire((17.0, -1.8), ISENSE)
wire(ua.out, ISENSE); dot(ISENSE)
wire(ISENSE, (24, ISENSE[1]))
d.add(elm.Dot(open=True).at((24, ISENSE[1])).label('ADC: ISENSE 0.75 V/A', loc='right'))

# --- U2B: error integrator ----------------------------------------------------
ub = d.add(elm.Opamp(leads=True).right().at((5, 0.0)).anchor('in1'))
text((6.2, -2.3), 'U2B ½ LT1013', fontsize=8)
wire((17.0, -1.8), (17.0, -5.5), (4.2, -5.5), (4.2, ub.in2[1]), ub.in2)
text((10.5, -5.1), 'ISENSE', fontsize=8)
# PI feedback out -> in1
dot((4.6, 0.0))
wire((4.6, 0.0), (4.6, 1.4))
d.add(elm.Resistor().endpoints((4.6, 1.4), (6.6, 1.4)).label('10k', loc='top'))
d.add(elm.Capacitor().endpoints((6.6, 1.4), (8.8, 1.4)).label('22 nF', loc='top'))
wire((8.8, 1.4), (8.8, ub.out[1]))
wire(ub.out, (9.6, ub.out[1])); dot((8.8, ub.out[1]))
# out -> 1k -> D1 -> FB
d.add(elm.Resistor().endpoints((9.6, ub.out[1]), (9.6, 2.6)).label('1k', loc='bottom'))
d.add(elm.Diode().endpoints((9.6, 2.6), (9.6, 4.6)).label('D1\n1N4148', loc='bottom'))
wire((9.6, 4.6), (9.6, 6.6), (12.5, 6.6), (12.5, 7.5)); dot((12.5, 7.5))

# --- set point: PWM -> RC x2 -> VSET ------------------------------------------
Y = 2.5
d.add(elm.Dot(open=True).at((-3, Y)).label('PWn (Blue Pill, 2 kHz)', loc='left'))
d.add(elm.Resistor().endpoints((-3, Y), (-0.6, Y)).label('4.7k', loc='top'))
d.add(elm.Capacitor().endpoints((-0.6, Y), (-0.6, Y - 1.8)).label('2.2 µF', loc='bottom'))
gnd((-0.6, Y - 1.8)); dot((-0.6, Y))
d.add(elm.Resistor().endpoints((-0.6, Y), (1.8, Y)).label('4.7k', loc='top'))
d.add(elm.Capacitor().endpoints((1.8, Y), (1.8, Y - 1.8)).label('2.2 µF', loc='bottom'))
gnd((1.8, Y - 1.8)); dot((1.8, Y))
d.add(elm.Resistor().endpoints((-2.2, Y), (-2.2, Y - 1.8)).label('100k', loc='bottom'))
gnd((-2.2, Y - 1.8)); dot((-2.2, Y))
wire((1.8, Y), (3.0, Y))
text((2.6, Y + 0.4), 'VSET', fontsize=8)
d.add(elm.Resistor().endpoints((3.0, Y), (3.0, 0.0)).label('10k', loc='bottom'))
wire((3.0, 0.0), ub.in1)

# --- VOUT measurement -------------------------------------------------------------
d.add(elm.Resistor().endpoints((18.8, 10.2), (18.8, 12.8)).label('100k', loc='bottom'))
dot((18.8, 10.2))
wire((18.8, 12.8), (24.5, 12.8)); dot((23, 12.8))
d.add(elm.Resistor().endpoints((23, 12.8), (23, 10.9)).label('12k', loc='bottom'))
gnd((23, 10.9))
d.add(elm.Dot(open=True).at((24.5, 12.8)).label('ADC: VOUT / 9.3', loc='right'))

# --- notes -------------------------------------------------------------------
text((10, -7.6),
     'U2 LT1013 (DIP-8) on 5 V; the integrator rises when ISENSE > VSET and lifts FB above 1 V through D1: the buck lowers the current.\n'
     'PWn = 0, ENn = 0 (MCU in reset / not flashed): VSET 0 V, EN off - dark. No LEDs: VOUT held at ~24 V by R1 / R2 (FB = 1 V).\n'
     'Values of the loop (10k / 22 nF) - a starting point, tuned on the bench. Pinout - the LMR33640 datasheet.',
     fontsize=8)

d.save(out, dpi=140) if out.endswith('.png') else d.save(out)
print(out)

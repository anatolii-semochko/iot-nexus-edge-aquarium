# One main channel of the aquarium light node, ANALOG dimming (an
# experiment, 2026-12-06): the PWM filtered to a DC voltage on DIM - the
# LED current is steady, not pulsed; the PT4115 driver module, the LED
# string, the INA219 in the LED- wire.
# Built on main channel 1 (Warm White), measured 2026-12-06 - see
# ../next-board.md for what it showed.
# Usage: python channel_dc.py [out.svg | out.png]
import os
import sys
import schemdraw
import schemdraw.elements as elm

here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'channel_dc.svg')

d = schemdraw.Drawing(show=False)
d.config(fontsize=11, unit=3, lw=1.4)

def wire(*pts):
    for a, b in zip(pts, pts[1:]):
        d.add(elm.Line().endpoints(a, b))

def dot(p):
    d.add(elm.Dot().at(p))

def frame(x1, y1, x2, y2, ls='--', lw=1):
    for a, b in (((x1, y1), (x2, y1)), ((x2, y1), (x2, y2)), ((x2, y2), (x1, y2)), ((x1, y2), (x1, y1))):
        d.add(elm.Line().endpoints(a, b).linestyle(ls).linewidth(lw))

def text(p, s, **kw):
    d.add(elm.Label().at(p).label(s, **kw))

RAIL = 11
# --- supply rail -------------------------------------------------------
d.add(elm.Dot(open=True).at((-4, RAIL)).label('VIN 12-24 V\n(after INA226 IN-)', loc='left'))
wire((-4, RAIL), (13.5, RAIL))

# --- driver module (dashed frame) --------------------------------------
frame(1.5, 2.6, 15, 12.2)
text((8.2, 12.6), 'PT4115 driver module (one channel; JST: VCC = VIN, PWn = DIM, GND)', fontsize=10)

# PT4115 IC
frame(3, 4.8, 8, 8.6, '-', 1.4)
text((5.5, 6.9), 'PT4115', fontsize=12)
wire((4, 8.6), (4, RAIL)); dot((4, RAIL)); text((4.45, 8.2), 'VIN', fontsize=8)
wire((8, 8), (11, 8)); text((7.4, 8.0), 'CSN', fontsize=8)
wire((8, 6), (13.5, 6)); text((7.5, 6.0), 'SW', fontsize=8)
wire((3, 6.2), (1.5, 6.2)); text((3.55, 6.2), 'DIM', fontsize=8)
wire((5.5, 4.8), (5.5, 2.6)); text((5.5, 5.15), 'GND', fontsize=8)

# Sense resistor VIN -> LED+
d.add(elm.ResistorIEC().endpoints((11, RAIL), (11, 8))
      .label('Rs\nR200\n0.2 Ω', loc='bottom', ofst=0.15))
dot((11, RAIL)); dot((11, 8))
wire((11, 8), (11, 2.6))   # LED+ out (crosses SW, no joint)

# Freewheel diode and inductor
d.add(elm.Schottky().endpoints((13.5, 6), (13.5, RAIL)).label('D', loc='bottom'))
d.add(elm.Inductor2(loops=3).endpoints((13.5, 6), (13.5, 2.6)).label('L', loc='bottom'))
dot((13.5, 6))

# module pads
for x, name in ((11, 'LED+'), (13.5, 'LED-'), (5.5, 'GND')):
    d.add(elm.Dot(open=True).at((x, 2.6)))
    text((x + 0.25, 2.1), name, fontsize=9, halign='left')
d.add(elm.Dot(open=True).at((1.5, 6.2)))

# --- DIM: Blue Pill PWM -> two RC stages -> DC on DIM --------------------
d.add(elm.Dot(open=True).at((-14, 6.2)).label('Blue Pill PWn\n(PWM 1 kHz,\n0-3.3 V)', loc='left'))
d.add(elm.ResistorIEC().endpoints((-14, 6.2), (-10.5, 6.2)).label('R1 1 kΩ', loc='top'))
d.add(elm.Capacitor().endpoints((-10.5, 6.2), (-10.5, 2.6)).label('C1\n10 µF', loc='bottom'))
d.add(elm.Ground().at((-10.5, 2.6)))
dot((-10.5, 6.2))
d.add(elm.ResistorIEC().endpoints((-10.5, 6.2), (-7, 6.2)).label('R2 1 kΩ', loc='top'))
d.add(elm.Capacitor().endpoints((-7, 6.2), (-7, 2.6)).label('C2\n10 µF', loc='bottom'))
d.add(elm.Ground().at((-7, 2.6)))
dot((-7, 6.2))
d.add(elm.ResistorIEC().endpoints((-3.5, 6.2), (-3.5, 2.6)).label('R3\n6.8 kΩ', loc='bottom'))
d.add(elm.Ground().at((-3.5, 2.6)))
dot((-3.5, 6.2))
wire((-7, 6.2), (1.5, 6.2))
text((-1.0, 6.75), 'DC 0-2.55 V', fontsize=9)
d.add(elm.Ground().at((5.5, 2.6)))

# --- LED string --------------------------------------------------------
wire((11, 2.6), (11, 1.6))
y = 1.6
for i in range(3):
    d.add(elm.LED().endpoints((11, y), (11, y - 2.7)).label(f'LED{i + 1}', loc='bottom'))
    y -= 2.7
wire((11, y), (11, -7.6))
text((11.3, -7.0), 'cathode', fontsize=9, halign='left')

# Rb across the string: it takes the off-state leakage (the INA219 input,
# the driver's switch - tens of uA) that made a dark string glow
dot((11, 1.6)); dot((11, -7.2))
wire((11, 1.6), (8.6, 1.6))
d.add(elm.ResistorIEC().endpoints((8.6, 1.6), (8.6, -7.2)).label('Rb\n10 kΩ', loc='top', ofst=0.15))
wire((8.6, -7.2), (11, -7.2))

# --- INA219 module (dashed frame) ---------------------------------------
frame(9.3, -12.6, 15.6, -7.6)
text((15.8, -10.1), 'INA219 module\n(0x40 .. 0x45)', fontsize=10, halign='left')
d.add(elm.Dot(open=True).at((11, -7.6))); text((10.2, -8.15), 'VIN+', fontsize=8)
d.add(elm.Dot(open=True).at((13.5, -7.6))); text((14.35, -8.15), 'VIN-', fontsize=8)
wire((11, -7.6), (11, -8.6))
wire((13.5, -7.6), (13.5, -8.6))
d.add(elm.ResistorIEC().endpoints((11, -8.6), (13.5, -8.6)).label('R100 0.1 Ω', loc='bottom', ofst=0.1))
frame(10.2, -11.6, 14.8, -9.9, '-', 1.4)
text((12.5, -10.75), 'INA219', fontsize=11)
# return to the driver's LED-
wire((13.5, -7.6), (13.5, -7.0), (16.5, -7.0), (16.5, 1.6), (13.5, 1.6), (13.5, 2.6))
# bus pins
for x, name in ((10.6, '3.3 V'), (11.8, 'GND'), (13.0, 'SCL\nPB6'), (14.2, 'SDA\nPB7')):
    wire((x, -11.6), (x, -12.6), (x, -13.6))
    if name == 'GND':
        d.add(elm.Ground().at((x, -13.6)))
    else:
        text((x, -14.4), name, fontsize=9)

# --- notes -------------------------------------------------------------
text((-14.5, -1.2),
     'Analog dimming (PT4115): < 0.3 V off, > 2.5 V full, floating - full\n'
     'DIM = duty x 3.3 V x R3 / (R1 + R2 + R3) = duty x 2.55 V\n'
     'Measured: I = 1.09 A x (duty - 0.05), linear to full;\n'
     '  under ~0.4 V the driver blinks - the floor 0.5 V = 16 % (~160 mA)\n'
     'Two RC stages - a 2nd-order low-pass: the 1 kHz ripple / ~3000,\n'
     '  a step settles (95 %) in ~65 ms (the INA219 averages 68 ms)\n'
     'R3 is the line\'s pull-down: the Blue Pill in reset -\n'
     '  the driver\'s own pull-up against R3 stays < 0.3 V (dark)\n'
     'Current: INA219 shunt / 0.1 Ω - now DC, any level\n'
     'String V = VIN - 0.1 V (Rs) - bus - I x 0.1 Ω, any time\n'
     'C1, C2: ceramic X7R 10 V; R: 0.125 W\n'
     'Rb 10 kΩ: no glow when off',
     fontsize=9, halign='left')

d.save(out, transparent=False) if out.endswith('.svg') else d.save(out, dpi=150, transparent=False)

# The aquarium light node's power: the supply input, its protection, the
# INA226 supply shunt, the bulk capacitors, both driver modules, the 5 V buck
# and the Blue Pill's 3.3 V. Usage: python power.py [out.svg | out.png]
import os
import sys
import schemdraw
import schemdraw.elements as elm

here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'power.svg')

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


VIN = 10   # the supply rail
GND = 0    # the ground rail

# --- input and protection ---------------------------------------------------
d.add(elm.Dot(open=True).at((0, VIN)).label('+12-24 V', loc='left'))
d.add(elm.Dot(open=True).at((0, GND)).label('GND', loc='left'))
d.add(elm.Fuse().endpoints((0, VIN), (3, VIN)).label('F1', loc='top'))
d.add(elm.Schottky().endpoints((3, VIN), (6, VIN))
      .label('D1 Schottky\n(or P-MOSFET)', loc='top'))
d.add(elm.Zener().endpoints((7.2, GND), (7.2, VIN)).label('TVS', loc='bottom'))
dot((7.2, VIN)); dot((7.2, GND))
wire((6, VIN), (9.4, VIN))

# --- INA226 module (WCMCU-226) ----------------------------------------------
frame(8.4, 4.6, 14.6, 12.4)
text((11.5, 12.85), 'INA226 module (WCMCU-226), 0x40', fontsize=10)
d.add(elm.ResistorIEC().endpoints((9.4, VIN), (12.6, VIN))
      .label('Rsh 10 mΩ\n(bridged until fitted)', loc='top', ofst=0.1))
dot((9.4, VIN)); dot((12.6, VIN))
frame(9, 6.4, 13.4, 8.4, '-', 1.4)
text((11.2, 7.4), 'INA226', fontsize=11)
wire((9.4, VIN), (9.4, 8.4)); text((9.95, 8.75), 'IN+', fontsize=8)
wire((12.6, VIN), (12.6, 8.4)); text((12.05, 8.75), 'IN-', fontsize=8)
# VBS is a separate pin on the module - a wire to IN- (the drivers' side)
wire((13.4, 7.4), (14, 7.4), (14, VIN)); text((13.75, 7.0), 'VBS', fontsize=8)
dot((14, VIN))
wire((12.6, VIN), (16, VIN))
for x, name in ((9.6, '3.3 V'), (10.8, 'GND'), (12.0, 'SCL\nPB14'), (13.2, 'SDA\nPB15')):
    wire((x, 6.4), (x, 4.6), (x, 3.6))
    if name == 'GND':
        d.add(elm.Ground().at((x, 3.6)))
    else:
        text((x, 2.8), name, fontsize=9)

# --- bulk capacitors ----------------------------------------------------------
d.add(elm.Capacitor(polar=True).endpoints((16, VIN), (16, GND))
      .label('C1\n470 µF\n35 V', loc='bottom'))
d.add(elm.Capacitor().endpoints((18, VIN), (18, GND)).label('C2\n100 nF', loc='bottom'))
for x in (16, 18):
    dot((x, VIN)); dot((x, GND))
wire((16, VIN), (33, VIN))

# --- driver modules -----------------------------------------------------------
def driver(x1, x2, title, jst):
    frame(x1, 3, x2, 7, '-', 1.4)
    text(((x1 + x2) / 2, 5.6), title, fontsize=10)
    text(((x1 + x2) / 2, 4.3), jst, fontsize=8)
    cx = x1 + 0.8
    wire((cx, VIN), (cx, 7)); dot((cx, VIN)); text((cx + 0.55, 7.35), 'VCC', fontsize=8)
    wire((cx, 3), (cx, GND)); dot((cx, GND)); text((cx + 0.6, 2.65), 'GND', fontsize=8)


driver(19.8, 24.6, '8-ch PT4115', 'VCC + GND of all 4 JST\nPW1-8: PA0-PA3, PA6, PA7, PB0, PB1')
driver(25.6, 30.0, '4-ch PT4115', 'VCC + GND of both JST\nPW1-4: PA8-PA10, PB8')

# --- 5 V buck -------------------------------------------------------------------
frame(31.4, 3, 35, 7, '-', 1.4)
text((33.2, 5.6), 'buck 5 V', fontsize=10)
text((33.2, 4.4), 'set and check\nbefore the Blue Pill', fontsize=8)
wire((33, VIN), (33, 7)); dot((33, VIN))
text((33.55, 7.35), 'IN+', fontsize=8)
wire((33, 3), (33, GND)); dot((33, GND)); text((33.6, 2.65), 'IN-', fontsize=8)
wire((35, 6), (41.6, 6)); text((35.6, 6.35), 'OUT+', fontsize=8)
wire((35, 4), (35.4, 4), (35.4, GND)); dot((35.4, GND)); text((35.4, 3.6), 'OUT-', fontsize=8, halign='left')
d.add(elm.Capacitor(polar=True).endpoints((37.8, 6), (37.8, GND)).label('C3\n22-47 µF', loc='top'))
d.add(elm.Capacitor().endpoints((39.4, 6), (39.4, GND)).label('C4\n100 nF', loc='bottom'))
for x in (37.8, 39.4):
    dot((x, 6)); dot((x, GND))

# --- Blue Pill ------------------------------------------------------------------
frame(41.6, 2, 45.6, 8, '-', 1.4)
text((43.6, 5.2), 'Blue Pill\nLDO 3.3 V', fontsize=10)
text((42.05, 6.35), '5V', fontsize=8)
wire((43.6, 2), (43.6, GND)); dot((43.6, GND)); text((44.0, 2.35), 'G', fontsize=8)
wire((45.6, 6), (47.6, 6)); text((45.2, 6.35), '3.3', fontsize=8)
d.add(elm.Dot(open=True).at((47.6, 6)).label('3.3 V: VCC of\nINA219 x8, INA226,\nWCMCU-230', loc='right'))

# --- ground rail ------------------------------------------------------------------
wire((0, GND), (43.6, GND))
d.add(elm.Ground().at((22, GND)))

# --- notes ------------------------------------------------------------------------
text((0, -3.2),
     'The JST VCC of a driver module is its supply (VIN, 12-24 V), not logic: '
     'its 47 µF / 35 V sits at every connector.\n'
     'Feed every connector (a JST carries two channels). PW lines: 10 kΩ to GND each, '
     'see the channel drawing.\n'
     'INA226: IN+ - the supply side, IN- and VBS - the drivers\' side; ALE not connected. '
     'The buck is after the shunt - the board\'s whole current.\n'
     'Never the board supply and the USB / ST-Link 3.3 V at once.',
     fontsize=9, halign='left')

d.save(out, transparent=False) if out.endswith('.svg') else d.save(out, dpi=130, transparent=False)

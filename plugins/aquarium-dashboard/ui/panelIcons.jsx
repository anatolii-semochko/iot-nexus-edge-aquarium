import React, { useId } from 'react'
import { BUBBLE_COLOR, INK, LIGHTNING_COLOR, STATE_COLORS, STROKE_THIN, ZONE_COLORS, line, solidColor } from './panelTheme'
import tapBodyUrl from './tap-body.png?inline'
import tapWaterUrl from './tap-water.png?inline'
import co2BodyUrl from './co2-body.png?inline'
import co2LabelUrl from './co2-label.png?inline'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'

// Aquarium info panel elements (AGENTS_TO_DO.md 2026-09-29) - own vector
// drawings in one line style (`line()`: same stroke width everywhere),
// recolored by state. Each takes scene coordinates `x`/`y` of its own
// top-left corner; everything inside is local.

const colorOf = (state) => STATE_COLORS[state] ?? STATE_COLORS.absent

// Mirrors its content horizontally every 0.4 s (see the `.aq-flip*`
// rules in AquariumInfoPanel.jsx) - around its own bounding-box center,
// or around the vertical line x = `axisX` (local units) when given - the
// tap's stream is not centered in its image.
const Flip = ({ on, axisX, children }) => {
  if (axisX == null) return <g className={on ? 'aq-flip' : undefined}>{children}</g>
  return (
    <g transform={`translate(${axisX} 0)`}>
      <g className={on ? 'aq-flip-axis' : undefined}>
        <g transform={`translate(${-axisX} 0)`}>{children}</g>
      </g>
    </g>
  )
}

export const Weather = ({ x, y, state, thunder }) => {
  const c = colorOf(state)
  const raining = state === 'active' || state === 'error'
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Weather</title>
      <path d="M50 110 A32 32 0 0 1 44 47 A50 50 0 0 1 135 25 A40 40 0 0 1 205 50 A30 30 0 0 1 222 110 Z" {...line(c)} />
      {raining &&
        [80, 118, 156, 194].map((dx) => (
          <path
            key={dx}
            d={`M${dx} 124 C${dx - 7} 134 ${dx - 7} 143 ${dx} 143 C${dx + 7} 143 ${dx + 7} 134 ${dx} 124 Z`}
            {...line(c, { fill: c })}
          />
        ))}
      {thunder && (
        <polygon
          points="133,30 103,82 126,82 109,130 163,66 138,66 157,30"
          {...line(LIGHTNING_COLOR, { fill: LIGHTNING_COLOR })}
        />
      )}
    </g>
  )
}

// T8 tube; the fill bar shows power as a share of `maxW`.
export const Lamp = ({ x, y, state, powerW, maxW }) => {
  const c = colorOf(state)
  const thin = (color) => line(color, { strokeWidth: STROKE_THIN })
  const clipId = useId()
  const on = state === 'active' || state === 'error'
  const pct = on && maxW > 0 ? Math.min(1, Math.max(0, (powerW ?? 0) / maxW)) : 0
  const fill = state === 'error' ? ZONE_COLORS.red : STATE_COLORS.active
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Light</title>
      <defs>
        <clipPath id={clipId}>
          <rect x={40} y={20} width={400} height={44} rx={22} />
        </clipPath>
      </defs>
      {pct > 0 && <rect x={40} y={20} width={400 * pct} height={44} fill={fill} opacity={0.85} clipPath={`url(#${clipId})`} />}
      <rect x={40} y={20} width={400} height={44} rx={22} {...thin(c)} />
      <rect x={20} y={27} width={20} height={30} rx={4} {...thin(c)} />
      <rect x={440} y={27} width={20} height={30} rx={4} {...thin(c)} />
      <path d="M8 35 H20 M8 49 H20 M460 35 H472 M460 49 H472" {...thin(c)} />
      {state !== 'absent' && (
        <text x={240} y={50} textAnchor="middle" fontSize={20} fontWeight={700} fill={INK}>
          {on ? `${(powerW ?? 0).toFixed(1)}W` : 'OFF'}
        </text>
      )}
      {on &&
        [-3, -2, -1, 0, 1, 2, 3].map((i) => (
          <line key={i} x1={240 + i * 52} y1={84} x2={240 + i * 72} y2={126} {...thin(c)} />
        ))}
    </g>
  )
}

// Refill tap - the user's own tap.png split in two layers
// (tap-body.png: white mask of the tap, painted in the state color with
// its highlights kept as lighter areas; tap-water.png: the stream in its
// own blues). Water only while refilling, mirrored every 0.4 s.
// Local size = the image's 198 x 170; the splash sits at the bottom edge.
export const TAP_SIZE = { w: 198, h: 170 }
// Measured on the images: the stream's vertical axis, and the inlet on
// the right (rows 49-68, ends at x 195) the refill pipe joins.
const TAP_STREAM_AXIS = 76
export const TAP_INLET = { x: 195, y: 58.5, height: 20 }
export const Tap = ({ x, y, state }) => {
  const c = colorOf(state)
  const maskId = useId()
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Fresh water refill</title>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={TAP_SIZE.w} height={TAP_SIZE.h}>
          <image href={tapBodyUrl} width={TAP_SIZE.w} height={TAP_SIZE.h} />
        </mask>
      </defs>
      <rect width={TAP_SIZE.w} height={TAP_SIZE.h} fill={c} mask={`url(#${maskId})`} />
      {state === 'active' && (
        <Flip on axisX={TAP_STREAM_AXIS}>
          <image href={tapWaterUrl} width={TAP_SIZE.w} height={TAP_SIZE.h} />
        </Flip>
      )}
    </g>
  )
}

// Three-stage canister filter.
export const Filter = ({ x, y, state }) => {
  const c = colorOf(state)
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Filter</title>
      <rect x={0} y={0} width={180} height={30} rx={8} {...line(c)} />
      {[12, 68, 124].map((tx) => (
        <g key={tx}>
          <rect x={tx + 8} y={30} width={28} height={10} rx={2} {...line(c)} />
          <rect x={tx} y={40} width={44} height={145} rx={22} {...line(c)} />
          <path d={`M${tx + 14} 108 H${tx + 30} M${tx + 14} 122 H${tx + 30}`} {...line(c)} />
        </g>
      ))}
    </g>
  )
}

// Wall boiler shape (after heater.png): domed top and bottom, a dial,
// a short collar below - no pipes, they read as legs.
export const Heater = ({ x, y, state }) => {
  const c = colorOf(state)
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Heater</title>
      <path d="M8 26 Q8 6 46 6 Q84 6 84 26 V116 Q84 134 46 134 Q8 134 8 116 Z" {...line(c)} />
      <path d="M8 34 Q46 44 84 34 M8 110 Q46 120 84 110" {...line(c)} />
      <circle cx={46} cy={70} r={17} {...line(c)} />
      <circle cx={46} cy={70} r={10} {...line(c)} />
      <path d="M46 70 L52 64" {...line(c)} />
      <path d="M30 134 V142 H62 V134" {...line(c)} />
    </g>
  )
}

// Circulation pump: volute + motor.
export const Pump = ({ x, y, state }) => {
  const c = colorOf(state)
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Pump</title>
      <circle cx={50} cy={76} r={30} {...line(c)} />
      <circle cx={50} cy={76} r={10} {...line(c)} />
      <path d="M42 47 V8 M58 47 V8 M36 8 H64 M20 68 H4 M20 84 H4 M4 68 V84" {...line(c)} />
      <rect x={80} y={62} width={10} height={28} rx={2} {...line(c)} />
      <rect x={90} y={40} width={92} height={70} rx={10} {...line(c)} />
      <path d="M106 58 H166 M106 75 H166 M106 92 H166" {...line(c)} />
    </g>
  )
}

// External canister bio-filter: pump head with in/out hose connectors,
// side latches, a body with stacked media baskets.
export const CanisterFilter = ({ x, y, state }) => {
  const c = colorOf(state)
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Bio-filter</title>
      <path d="M36 12 V-6 M28 -6 H44 M76 12 V-6 M68 -6 H84" {...line(c)} />
      <path d="M20 26 Q20 12 56 12 Q92 12 92 26" {...line(c)} />
      <rect x={10} y={26} width={92} height={20} rx={6} {...line(c)} />
      <rect x={14} y={46} width={84} height={86} rx={8} {...line(c)} />
      <path d="M14 75 H98 M14 104 H98" {...line(c)} />
      <rect x={0} y={40} width={10} height={22} rx={3} {...line(c)} />
      <rect x={102} y={40} width={10} height={22} rx={3} {...line(c)} />
    </g>
  )
}

// Aquarium air compressor - flat, partly simplified illustration after
// the user's images/air-compressor.png (2026-10-01): finned aluminium
// block, black motor, handle, silver dome with a brass outlet; mirrored (outlet on the left, towards the bubble column),
// stickers left out. Natural colors active and inactive (the bubbles show
// it is running), the same shape in light greys when not added, in reds
// on error. Local size ~186 x 104; the brass outlet's tip is at (16, 59).
const COMPRESSOR_PALETTES = {
  natural: { dark: '#26292d', metal: '#c4c9cf', metalDark: '#7d858e', metalLight: '#e8ebee', brass: '#c9a14a' },
  absent: { dark: '#c3cad3', metal: '#e9edf1', metalDark: '#cfd5dc', metalLight: '#f6f8fa', brass: '#d9dee4' },
  error: { dark: '#c43c3c', metal: '#f4c4c4', metalDark: '#e55353', metalLight: '#fbe3e3', brass: '#ec9a9a' },
}
export const AIR_COMPRESSOR_OUTLET = { x: 16, y: 59 }
export const AirPump = ({ x, y, state }) => {
  const p = COMPRESSOR_PALETTES[state === 'absent' ? 'absent' : state === 'error' ? 'error' : 'natural']
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Air pump (O2)</title>
      <g transform="translate(10 0)">
        {/* handle */}
        <path d="M60 24 V9 Q60 6 63 6 H127 Q130 6 130 9 V24" fill="none" stroke={p.dark} strokeWidth={6} strokeLinejoin="round" />
        {/* feet */}
        <rect x={50} y={90} width={22} height={13} rx={3} fill={p.dark} />
        <rect x={118} y={90} width={22} height={13} rx={3} fill={p.dark} />
        {/* outlet: brass fitting, silver nozzle, dome */}
        <rect x={6} y={52} width={6} height={14} rx={1.5} fill={p.brass} />
        <rect x={11} y={53} width={13} height={12} rx={2} fill={p.metalLight} />
        <path d="M46 30 C30 34 22 44 22 59 C22 74 30 84 46 88 Z" fill={p.metal} />
        <path d="M40 36 C30 41 27 49 27 59 C27 69 30 77 40 82" fill="none" stroke={p.metalDark} strokeWidth={2} />
        {/* finned block */}
        <rect x={44} y={20} width={102} height={8} rx={2} fill={p.metalDark} />
        <rect x={44} y={26} width={102} height={66} rx={4} fill={p.metal} />
        <rect x={44} y={26} width={102} height={6} rx={3} fill={p.metalLight} />
        {[52, 66, 112, 126].map((fx) => (
          <rect key={fx} x={fx} y={34} width={7} height={54} rx={2} fill={p.metalDark} />
        ))}
        <rect x={80} y={34} width={26} height={54} rx={3} fill={p.metalLight} />
        <rect x={88} y={44} width={10} height={24} rx={2} fill={p.metalDark} />
        {/* motor */}
        <rect x={144} y={32} width={6} height={58} fill={p.metalDark} />
        <rect x={148} y={28} width={44} height={66} rx={14} fill={p.dark} />
        <rect x={155} y={36} width={6} height={50} rx={3} fill="#fff" opacity={0.14} />
        <rect x={163} y={90} width={14} height={11} rx={3} fill={p.dark} />
      </g>
    </g>
  )
}

// CO2 cylinder - the user's own images/co2.png, cropped and split like
// the tap: co2-body.png (white mask of the black cylinder + lettering,
// painted with `solidColor(state)`) over co2-label.png (the white label
// patch, kept white). Local size: height 100, width by the image aspect;
// the valve outlet sits on the left edge at mid height.
const CO2_IMAGE = { w: 886, h: 342 }
export const CO2_SIZE = { w: (100 * CO2_IMAGE.w) / CO2_IMAGE.h, h: 100 }
export const Co2Cylinder = ({ x, y, state }) => {
  const maskId = useId()
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>CO2</title>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={CO2_SIZE.w} height={CO2_SIZE.h}>
          <image href={co2BodyUrl} width={CO2_SIZE.w} height={CO2_SIZE.h} />
        </mask>
      </defs>
      <image href={co2LabelUrl} width={CO2_SIZE.w} height={CO2_SIZE.h} />
      <rect width={CO2_SIZE.w} height={CO2_SIZE.h} fill={solidColor(state)} mask={`url(#${maskId})`} />
    </g>
  )
}

// Peristaltic dosing pump - the tube loops over a rotor whose rollers
// press it.
export const DosingPump = ({ x, y, state }) => {
  const c = colorOf(state)
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={0} y={0} width={44} height={44} rx={9} {...line(c)} />
      <path d="M9 44 V25 A13 13 0 0 1 35 25 V44" {...line(c)} />
      <circle cx={22} cy={25} r={5} {...line(c)} />
      {[-90, 30, 150].map((a) => (
        <circle
          key={a}
          cx={22 + 9 * Math.cos((a * Math.PI) / 180)}
          cy={25 + 9 * Math.sin((a * Math.PI) / 180)}
          r={2.5}
          fill={c}
        />
      ))}
    </g>
  )
}

const BOTTLE_WIDTH = 58
const BOTTLE_PATH = 'M22 8 V20 Q3 30 3 46 V150 Q3 160 13 160 H45 Q55 160 55 150 V46 Q55 30 36 20 V8 Z'
const BOTTLE_TOP = 30
const BOTTLE_BOTTOM = 160

// Fertilizer bottle - only present or not; when present both the
// contour and the fill take the level's zone color (limits: warnLow /
// errLow in %). Its dosing pump carries the on/off/error state.
export const Bottle = ({ x, y, present, level, limits }) => {
  const clipId = useId()
  const lv = Math.min(100, Math.max(0, level ?? 0))
  const top = BOTTLE_BOTTOM - ((BOTTLE_BOTTOM - BOTTLE_TOP) * lv) / 100
  const c = present ? ZONE_COLORS[zoneAt(lv, limits)] : STATE_COLORS.absent
  const thin = line(c, { strokeWidth: STROKE_THIN })
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <clipPath id={clipId}>
          <path d={BOTTLE_PATH} />
        </clipPath>
      </defs>
      {present && lv > 0 && (
        <rect x={0} y={top} width={BOTTLE_WIDTH} height={BOTTLE_BOTTOM - top} fill={c} opacity={0.75} clipPath={`url(#${clipId})`} />
      )}
      <rect x={20} y={0} width={18} height={9} rx={2} {...thin} />
      <path d={BOTTLE_PATH} {...thin} />
    </g>
  )
}

// Deterministic bubble column (same layout every render).
const bubbleLayout = (seed, count) => {
  let s = seed
  const rnd = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  const bubbles = Array.from({ length: count }, (_, i) => {
    const t = i / count // 0 = bottom, 1 = surface
    return { t, dx: (rnd() - 0.5) * (30 + 60 * t), r: 3 + rnd() * (4 + 9 * t) }
  })
  // The lowest bubble leaves the tube itself: small, centered, 1.5 units
  // off to the side opposite the next one (it used to appear far to the
  // side).
  bubbles[0].dx = bubbles[1].dx >= 0 ? -1.5 : 1.5
  bubbles[0].r = 2.5
  return bubbles
}
const BUBBLES_A = bubbleLayout(7, 34)
const BUBBLES_B = bubbleLayout(19, 34)

// Gas bubbles rising from `bottom` to `top` around `cx` (the tube's
// outlet); only while the supply is active - none when off, not added or
// in error (a faulty compressor/cylinder delivers no gas) -, mirrored
// around the tube's axis. Blue, 2 px lines.
export const Bubbles = ({ cx, bottom, top, state, variant = 0 }) => {
  if (state !== 'active') return null
  const c = BUBBLE_COLOR
  const layout = variant ? BUBBLES_B : BUBBLES_A
  return (
    <Flip on axisX={cx}>
      {layout.map((b, i) => (
        <circle key={i} cx={cx + b.dx} cy={bottom - b.t * (bottom - top)} r={b.r} {...line(c, { strokeWidth: 2 })} />
      ))}
    </Flip>
  )
}

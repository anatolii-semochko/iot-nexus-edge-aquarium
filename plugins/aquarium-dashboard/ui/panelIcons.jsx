import React, { useId } from 'react'
import { BUBBLE_COLOR, INK, STATE_COLORS, STROKE_THIN, ZONE_COLORS, line } from './panelTheme'
import tapBodyUrl from './tap-body.png?inline'
import tapWaterUrl from './tap-water.png?inline'
import co2Url from './co2-cylinder.png?inline'
import cloudUrl from './weather-cloud.png?inline'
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

// Recolors a raster element by state (SVG filter): 'grey' (desaturated),
// 'absent' (pale grey), 'error' (red-tinted). Put it in <defs> and apply
// `filter={url(#id)}` only when a look is set - natural colors otherwise.
const StateLook = ({ id, look }) => (
  <filter id={id} colorInterpolationFilters="sRGB">
    <feColorMatrix type="saturate" values="0" result="grey" />
    {look === 'absent' && (
      <feComponentTransfer>
        <feFuncR type="linear" slope={0.3} intercept={0.68} />
        <feFuncG type="linear" slope={0.3} intercept={0.7} />
        <feFuncB type="linear" slope={0.3} intercept={0.73} />
      </feComponentTransfer>
    )}
    {look === 'error' && (
      <>
        <feComponentTransfer in="grey" result="light">
          <feFuncR type="linear" slope={0.55} intercept={0.45} />
          <feFuncG type="linear" slope={0.55} intercept={0.45} />
          <feFuncB type="linear" slope={0.55} intercept={0.45} />
        </feComponentTransfer>
        <feFlood floodColor="#e55353" result="red" />
        <feBlend in="light" in2="red" mode="multiply" result="tinted" />
        <feComposite in="tinted" in2="SourceAlpha" operator="in" />
      </>
    )}
  </filter>
)

// Weather (2026-10-03): the cloud is the user's images/cloud-thunder.jpg
// (background, drops and bolt removed - weather-cloud.png), stretched
// ~15 % wider; rain drops and the bolt are drawn here, placed under the
// cloud like in images/rain-thunder.png (the bolt's top tucked under the
// cloud; the two rows of drops swap places every 0.5 s while it rains,
// the bolt lies on top of them). Cloud colors: natural while raining (state active), grey when
// not (inactive), pale grey when not added, red-tinted on error. Drops
// only while raining; the bolt only in thunder mode. Local size 300 x 170
// (the bolt's tip at y 170).
const CLOUD = { w: 300, h: 115 } // 1271 x 559 source, stretched 1.15 in width
// Two even rows of drops, step 40, offset half a step from each other.
// While it rains the rows swap places every 0.5 s (`.aq-rain-a/-b` in
// AquariumInfoPanel.jsx move them by RAIN_ROW_GAP), so at each level the
// drops alternate between two positions - all slanted the same way, unlike
// a mirror flip, which reversed the slant and read as changing wind.
const RAIN_ROW_GAP = 23
// Top row at 118: the drops sit vertically centered between the cloud's
// lower edge and the water surface (2026-10-03; were 10 lower).
const RAIN_TOP = 118
const RAIN_ROWS = [
  { y: RAIN_TOP, xs: [40, 80, 120, 160, 200, 240, 280], className: 'aq-rain-a' },
  { y: RAIN_TOP + RAIN_ROW_GAP, xs: [20, 60, 100, 140, 180, 220, 260], className: 'aq-rain-b' },
]
const Drop = ({ x, y }) => (
  <g transform={`translate(${x} ${y}) rotate(18)`}>
    <path d="M0 -11 C-3 -5 -7 0 -7 4 A7 7 0 0 0 7 4 C7 0 3 -5 0 -11 Z" fill="#1f9ad6" />
    <path d="M-3 3 A4 4 0 0 0 1 7" fill="none" stroke="#9fdcf7" strokeWidth={1.6} strokeLinecap="round" />
  </g>
)
export const Weather = ({ x, y, state, thunder }) => {
  const filterId = useId()
  const raining = state === 'active'
  const look = state === 'absent' ? 'absent' : state === 'error' ? 'error' : raining ? null : 'grey'
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Weather</title>
      <defs>
        <StateLook id={filterId} look={look} />
      </defs>
      {raining &&
        RAIN_ROWS.map((row) => (
          <g key={row.y} className={row.className}>
            {row.xs.map((dx) => (
              <Drop key={dx} x={dx} y={row.y} />
            ))}
          </g>
        ))}
      {thunder && (
        <g>
          <polygon points="138,96 172,96 158,122 180,122 128,170 145,134 124,134" fill="#f5a623" />
          <polygon points="138,96 155,96 141,122 160,122 128,170 145,134 124,134" fill="#f8e45c" />
        </g>
      )}
      <image
        href={cloudUrl}
        width={CLOUD.w}
        height={CLOUD.h}
        preserveAspectRatio="none"
        filter={look ? `url(#${filterId})` : undefined}
      />
    </g>
  )
}

// T8 tube drawn naturally (2026-10-02): glass tube with a contrasting
// light-blue glass outline, aluminium end caps,
// copper pins. The green fill bar inside shows power as a share of `maxW`
// (today's maximum); the text gives both "W" and that share in %. Natural
// look active and inactive, light greys when not added, reds on error.
const LAMP_PALETTES = {
  natural: { glass: '#eaf4fa', glassEdge: '#6dbdf9', alu: '#c4c9cf', aluDark: '#8d949c', aluLight: '#eceef1', copper: '#c87533', ray: '#f6c445' },
  absent: { glass: '#f3f6f8', glassEdge: '#d5dbe1', alu: '#e3e7ec', aluDark: '#cfd5dc', aluLight: '#f6f8fa', copper: '#d5dbe1', ray: '#dde2e7' },
  error: { glass: '#fbe6e6', glassEdge: '#e58e8e', alu: '#f0b3b3', aluDark: '#d65a5a', aluLight: '#fbe3e3', copper: '#c43c3c', ray: '#e58e8e' },
}
const LampEnd = ({ x, flip, p }) => (
  <g transform={flip ? `translate(${x} 0) scale(-1 1)` : `translate(${x} 0)`}>
    <rect x={-14} y={33} width={15} height={5} rx={2} fill={p.copper} />
    <rect x={-14} y={46} width={15} height={5} rx={2} fill={p.copper} />
    <rect x={0} y={24} width={24} height={36} rx={4} fill={p.alu} />
    <rect x={0} y={24} width={24} height={7} rx={3} fill={p.aluLight} />
    <rect x={7} y={24} width={3} height={36} fill={p.aluDark} opacity={0.6} />
    <rect x={15} y={24} width={3} height={36} fill={p.aluDark} opacity={0.6} />
  </g>
)
export const Lamp = ({ x, y, state, powerW, maxW }) => {
  const p = LAMP_PALETTES[state === 'absent' ? 'absent' : state === 'error' ? 'error' : 'natural']
  const clipId = useId()
  const sheenId = useId()
  const on = state === 'active' || state === 'error'
  const share = on && maxW > 0 ? Math.min(1, Math.max(0, (powerW ?? 0) / maxW)) : 0
  const fill = state === 'error' ? ZONE_COLORS.red : STATE_COLORS.active
  const label = on ? `${(powerW ?? 0).toFixed(1)}W${maxW > 0 ? `  ${Math.round(share * 100)}%` : ''}` : 'OFF'
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Light</title>
      <defs>
        <clipPath id={clipId}>
          <rect x={40} y={20} width={400} height={44} rx={22} />
        </clipPath>
        {/* Soft round-glass volume (2026-10-04): a faint white glow fading
            out by mid-tube and a barely-there shade at the bottom - no
            sharp highlight band, the value text must stay easy to read. */}
        <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={0.35} />
          <stop offset="0.45" stopColor="#fff" stopOpacity={0} />
          <stop offset="0.75" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.06} />
        </linearGradient>
      </defs>
      <LampEnd x={18} p={p} />
      <LampEnd x={462} flip p={p} />
      <rect x={40} y={20} width={400} height={44} rx={22} fill={p.glass} opacity={0.9} />
      {share > 0 && <rect x={40} y={20} width={400 * share} height={44} fill={fill} opacity={0.85} clipPath={`url(#${clipId})`} />}
      <rect x={40} y={20} width={400} height={44} rx={22} fill={`url(#${sheenId})`} />
      <rect x={40} y={20} width={400} height={44} rx={22} fill="none" stroke={p.glassEdge} strokeWidth={2.5} />
      {state !== 'absent' && (
        // Values as large as the 44-unit tube allows; OFF stays small.
        <text
          x={240}
          y={on ? 54 : 50}
          textAnchor="middle"
          fontSize={on ? 34 : 20}
          fontWeight={700}
          fill={INK}
          style={{ whiteSpace: 'pre', fontVariantNumeric: 'tabular-nums' }}
        >
          {label}
        </text>
      )}
      {on &&
        [-3, -2, -1, 0, 1, 2, 3].map((i) => (
          <line key={i} x1={240 + i * 52} y1={84} x2={240 + i * 72} y2={126} {...line(p.ray, { strokeWidth: STROKE_THIN })} />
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

// Aquarium air compressor - flat, partly simplified illustration after
// the user's images/air-compressor.png (2026-10-01): finned aluminium
// block, black motor, handle, silver dome with a brass outlet; mirrored
// (outlet on the left, towards the bubble column), stickers left out. Natural colors active and inactive (the bubbles show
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

// CO2 cylinder - the user's own images/co2.png (2026-10-03 version: dark
// grey body, black outline, white lettering), background removed and
// cropped (co2-cylinder.png, 417 x 142). Natural colors active and
// inactive (the bubbles show it is running), pale grey when not added,
// red-tinted on error. Local size: height 100, width by the image aspect;
// the valve outlet sits on the left edge at mid height.
const CO2_IMAGE = { w: 417, h: 142 }
export const CO2_SIZE = { w: (100 * CO2_IMAGE.w) / CO2_IMAGE.h, h: 100 }
export const Co2Cylinder = ({ x, y, state }) => {
  const filterId = useId()
  const look = state === 'absent' ? 'absent' : state === 'error' ? 'error' : null
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>CO2</title>
      <defs>
        <StateLook id={filterId} look={look} />
      </defs>
      <image href={co2Url} width={CO2_SIZE.w} height={CO2_SIZE.h} filter={look ? `url(#${filterId})` : undefined} />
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
// around the tube's axis. Natural look: soft silvery-blue 1.33 px outline,
// faint white fill, a highlight on the larger ones.
export const Bubbles = ({ cx, bottom, top, state, variant = 0 }) => {
  if (state !== 'active') return null
  const c = BUBBLE_COLOR
  const layout = variant ? BUBBLES_B : BUBBLES_A
  return (
    <Flip on axisX={cx}>
      {layout.map((b, i) => {
        const cy = bottom - b.t * (bottom - top)
        return (
          <g key={i}>
            <circle cx={cx + b.dx} cy={cy} r={b.r} fill="#fff" fillOpacity={0.25} stroke={c} strokeWidth={1.33} vectorEffect="non-scaling-stroke" />
            {b.r > 4 && <circle cx={cx + b.dx - b.r * 0.38} cy={cy - b.r * 0.38} r={b.r * 0.22} fill="#fff" opacity={0.9} />}
          </g>
        )
      })}
    </Flip>
  )
}

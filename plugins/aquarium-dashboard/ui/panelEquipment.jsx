import React, { useId } from 'react'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'

// Equipment drawn in the air compressor's style (AGENTS_TO_DO.md
// 2026-10-02): flat, partly simplified illustrations after the user's
// reference images (images/bio-filter.png, water-pump.png, spiral
// heater.png, uv-lamp.png + uv-lamp-glow.png) - redrawn, not traced.
// Natural colors when active or inactive, the same shapes in light greys
// when not added, in reds on error. Each takes scene `x`/`y` of its own
// top-left corner.

const variantOf = (state) => (state === 'absent' ? 'absent' : state === 'error' ? 'error' : 'natural')

// Deterministic pseudo-random sequence (same drawing every render).
const sequence = (seed) => {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

const blurFilter = (id, std) => (
  <filter id={id} x="-60%" y="-60%" width="220%" height="220%">
    <feGaussianBlur stdDeviation={std} />
  </filter>
)

// --- Bio-filter ------------------------------------------------------------
// External canister filter after bio-filter.png, lower than the original:
// lid on top, three equal media sections - bio rings (top), uniform pellets
// (middle), blue sponge (bottom). Local size 120 x 128.

const BIO_PALETTES = {
  natural: {
    // dark asphalt housing (2026-10-04) - canister filters usually are
    lid: '#3d4247', lidLight: '#5c6268', lidDark: '#2a2e32', frame: '#34393e',
    ringBg: '#f3ecdd', ring: '#e2d1ae', ringEdge: '#bfa978', ringHole: '#a99263',
    stoneBg: '#6f6862', pellet: '#9b9187', pelletEdge: '#5e5852', pelletShine: '#c9c1b6',
    sponge: '#2f7fe6', spongeDot: '#8fc0ff',
  },
  absent: {
    lid: '#d5dbe1', lidLight: '#eef1f4', lidDark: '#c3cad3', frame: '#cfd5dc',
    ringBg: '#f6f8fa', ring: '#e9edf1', ringEdge: '#d5dbe1', ringHole: '#cfd5dc',
    stoneBg: '#d5dbe1', pellet: '#e3e7ec', pelletEdge: '#c9d0d8', pelletShine: '#f3f5f7',
    sponge: '#dfe4e9', spongeDot: '#eef1f4',
  },
  error: {
    lid: '#e57373', lidLight: '#f6c2c2', lidDark: '#c43c3c', frame: '#d65a5a',
    ringBg: '#fbe6e6', ring: '#f4c4c4', ringEdge: '#e58e8e', ringHole: '#d97373',
    stoneBg: '#c95454', pellet: '#e58e8e', pelletEdge: '#b84444', pelletShine: '#f6caca',
    sponge: '#e55353', spongeDot: '#f8c8c8',
  },
}

const SECTION = { x: 14, w: 92, h: 25, tops: [45, 72, 99] } // rings, stones, sponge

const BIO_RINGS = (() => {
  const out = []
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 9; col++) {
      out.push({ x: SECTION.x + 6 + col * 10 + (row % 2 ? 5 : 0), y: SECTION.tops[0] + 5 + row * 7.5 })
    }
  }
  return out.filter((p) => p.x < SECTION.x + SECTION.w - 3)
})()
// Middle layer (2026-10-02): uniform larger pellets in two staggered rows
// instead of random basalt stones.
const BIO_PELLETS = (() => {
  const out = []
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 9; col++) {
      const x = SECTION.x + 6 + col * 11 + (row ? 5.5 : 0)
      if (x < SECTION.x + SECTION.w - 2) out.push({ x, y: SECTION.tops[1] + 7 + row * 11 })
    }
  }
  return out
})()
const SPONGE_DOTS = (() => {
  const rnd = sequence(7)
  return Array.from({ length: 70 }, () => ({
    x: SECTION.x + 2 + rnd() * (SECTION.w - 4),
    y: SECTION.tops[2] + 2 + rnd() * (SECTION.h - 4),
  }))
})()

export const BioFilter = ({ x, y, state }) => {
  const p = BIO_PALETTES[variantOf(state)]
  const clipId = useId()
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Bio-filter</title>
      <defs>
        <clipPath id={clipId}>
          <rect x={SECTION.x} y={SECTION.tops[0]} width={SECTION.w} height={SECTION.tops[2] + SECTION.h - SECTION.tops[0]} />
        </clipPath>
      </defs>
      {/* lid */}
      <path d="M8 32 Q8 9 32 7 H88 Q112 9 112 32 Z" fill={p.lid} />
      <path d="M22 14 Q24 11 34 10 H86 Q96 11 98 14 Z" fill={p.lidLight} />
      <rect x={2} y={30} width={116} height={11} rx={3} fill={p.lidDark} />
      {/* frame + media */}
      <rect x={8} y={40} width={104} height={86} rx={3} fill={p.frame} />
      <g clipPath={`url(#${clipId})`}>
        <rect x={SECTION.x} y={SECTION.tops[0]} width={SECTION.w} height={SECTION.h} fill={p.ringBg} />
        {BIO_RINGS.map((r, i) => (
          <g key={i}>
            <circle cx={r.x} cy={r.y} r={3.6} fill={p.ring} stroke={p.ringEdge} strokeWidth={0.8} />
            <circle cx={r.x} cy={r.y} r={1.3} fill={p.ringHole} />
          </g>
        ))}
        <rect x={SECTION.x} y={SECTION.tops[1]} width={SECTION.w} height={SECTION.h} fill={p.stoneBg} />
        {BIO_PELLETS.map((b, i) => (
          <g key={i}>
            <circle cx={b.x} cy={b.y} r={5.4} fill={p.pellet} stroke={p.pelletEdge} strokeWidth={0.8} />
            <circle cx={b.x - 1.8} cy={b.y - 1.8} r={1.5} fill={p.pelletShine} />
          </g>
        ))}
        <rect x={SECTION.x} y={SECTION.tops[2]} width={SECTION.w} height={SECTION.h} fill={p.sponge} />
        {SPONGE_DOTS.map((d, i) => (
          <circle key={i} cx={d.x} cy={d.y} r={0.9} fill={p.spongeDot} />
        ))}
      </g>
      <rect x={4} y={122} width={112} height={6} rx={2} fill={p.lidDark} />
    </g>
  )
}

// --- Water pump --------------------------------------------------------------
// After water-pump.png (inlet as in the user's water-pump-new.png): black
// ribbed inlet and outlet pipes, housing in
// `housingColor` (the flow gauge's current zone color - set by the
// panel), handle, base. Error: the whole pump red. Local size 190 x 120.

const PUMP_PALETTES = {
  natural: { dark: '#24272b', darkLight: '#4a4f56', shine: '#ffffff' },
  absent: { dark: '#c3cad3', darkLight: '#dde2e7', shine: '#ffffff', housing: '#e3e7ec' },
  error: { dark: '#b23a3a', darkLight: '#d46a6a', shine: '#ffffff', housing: '#e55353' },
}

// Inlet pipe and its two ribs (proportions measured from the user's
// images/water-pump-new.png, ~1.95 px per unit).
const INLET = { x: 0, y: 60, w: 40, h: 24, ribs: [10, 23.5], ribTop: 55, ribH: 34 }
// Cylinder body with a domed right end (like a gas cylinder / tank).
const HOUSING_PATH = 'M84 30 H166 C182 30 190 48 190 71 C190 94 182 112 166 112 H84 Z'

export const WaterPump = ({ x, y, state, housingColor }) => {
  const v = variantOf(state)
  const p = PUMP_PALETTES[v]
  const housing = v === 'natural' ? housingColor : p.housing
  const shadeId = useId()
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Pump</title>
      {/* base */}
      <rect x={58} y={110} width={132} height={9} rx={3} fill={p.dark} />
      {/* outlet pipe with ribs */}
      <rect x={47} y={4} width={22} height={40} rx={3} fill={p.dark} />
      <rect x={43} y={12} width={30} height={6} rx={2} fill={p.dark} />
      <rect x={43} y={24} width={30} height={6} rx={2} fill={p.dark} />
      <rect x={51} y={4} width={4} height={36} rx={2} fill={p.darkLight} />
      {/* pump chamber */}
      <rect x={38} y={36} width={46} height={72} rx={12} fill={p.dark} />
      {/* inlet - a horizontal ribbed pipe, like the outlet on top (the
          user's version, images/water-pump-new.png, 2026-10-03) */}
      <rect x={INLET.x} y={INLET.y} width={INLET.w} height={INLET.h} rx={6} fill={p.dark} />
      {INLET.ribs.map((rx) => (
        <rect key={rx} x={rx} y={INLET.ribTop} width={5} height={INLET.ribH} rx={2} fill={p.dark} />
      ))}
      {/* stator housing - a horizontal cylinder: vertical light-to-shadow
          shading over the housing color, a domed end like a tank's */}
      <defs>
        <linearGradient id={shadeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={0.15} />
          <stop offset="0.22" stopColor="#fff" stopOpacity={0.45} />
          <stop offset="0.45" stopColor="#fff" stopOpacity={0} />
          <stop offset="0.8" stopColor="#000" stopOpacity={0.12} />
          <stop offset="1" stopColor="#000" stopOpacity={0.35} />
        </linearGradient>
      </defs>
      <path d={HOUSING_PATH} fill={housing} />
      <path d={HOUSING_PATH} fill={`url(#${shadeId})`} />
      <path d="M128 30 A6 41 0 0 1 128 112" fill="none" stroke="#000" strokeOpacity={0.15} strokeWidth={2} />
      <rect x={78} y={30} width={10} height={82} rx={3} fill={p.dark} />
      {/* handle */}
      <path d="M102 31 V15 Q102 9 108 9 H162 Q168 9 168 15 V31" fill="none" stroke={p.dark} strokeWidth={7} strokeLinejoin="round" />
    </g>
  )
}

// --- Spiral heater -----------------------------------------------------------
// After spiral heater.png: plug head with cable, two rods, a coil. Grey
// coil when not heating; glowing (orange/yellow with a soft heat halo)
// while active. Local size 72 x 150.

const HEATER_PALETTES = {
  idle: { head: '#eceff2', headShade: '#c9ced4', dot: '#8d949c', cable: '#24272b', coil: '#9aa0a6', coilBack: '#7b828a' },
  hot: { head: '#eceff2', headShade: '#c9ced4', dot: '#8d949c', cable: '#24272b', coil: '#ffb02e', coilBack: '#e0531a' },
  absent: { head: '#f3f5f7', headShade: '#dde2e7', dot: '#cfd5dc', cable: '#c3cad3', coil: '#d5dbe1', coilBack: '#c3cad3' },
  error: { head: '#fbe3e3', headShade: '#f0b3b3', dot: '#d96b6b', cable: '#b23a3a', coil: '#e55353', coilBack: '#b23a3a' },
}
const COILS = [96, 109, 122, 135]
const COIL = { cx: 36, rx: 28, ry: 6.5 }

export const SpiralHeater = ({ x, y, state }) => {
  const key = state === 'absent' ? 'absent' : state === 'error' ? 'error' : state === 'active' ? 'hot' : 'idle'
  const p = HEATER_PALETTES[key]
  const glowId = useId()
  const left = COIL.cx - COIL.rx
  const right = COIL.cx + COIL.rx
  const coilArc = (cy, front) => `M${left} ${cy} A${COIL.rx} ${COIL.ry} 0 0 ${front ? 0 : 1} ${right} ${cy}`
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Heater</title>
      <defs>{blurFilter(glowId, 9)}</defs>
      {key === 'hot' && (
        <g>
          {/* heat radiation: a wide soft halo plus one small wavy ray per side */}
          <ellipse cx={COIL.cx} cy={114} rx={62} ry={50} fill="#ff8a1f" opacity={0.4} filter={`url(#${glowId})`} />
          <ellipse cx={COIL.cx} cy={116} rx={40} ry={30} fill="#ffb02e" opacity={0.45} filter={`url(#${glowId})`} />
          <path
            d="M-8 104 q-5 5 0 10 t0 10 M80 104 q5 5 0 10 t0 10"
            fill="none"
            stroke="#ff8a1f"
            strokeWidth={2.5}
            strokeLinecap="round"
            opacity={0.7}
          />
        </g>
      )}
      {/* cable + head */}
      <path d="M36 0 V12" stroke={p.cable} strokeWidth={6} strokeLinecap="round" />
      <path d="M20 12 H52 L49 46 Q48 50 44 50 H28 Q24 50 23 46 Z" fill={p.head} />
      <path d="M44 12 H52 L49 46 Q48 50 44 50 Z" fill={p.headShade} />
      {[20, 27, 34].map((dy) => (
        <circle key={dy} cx={36} cy={dy} r={1.6} fill={p.dot} />
      ))}
      {/* rods */}
      <path d={`M30 50 V${COILS[0]} M42 50 V${COILS[0] - 4}`} stroke={p.coil} strokeWidth={5} strokeLinecap="round" />
      {/* coil: back halves darker, front halves on top */}
      {COILS.map((cy) => (
        <path key={`b${cy}`} d={coilArc(cy, false)} fill="none" stroke={p.coilBack} strokeWidth={4.5} strokeLinecap="round" />
      ))}
      {COILS.map((cy) => (
        <path key={`f${cy}`} d={coilArc(cy, true)} fill="none" stroke={p.coil} strokeWidth={5.5} strokeLinecap="round" />
      ))}
      {key === 'hot' &&
        COILS.map((cy) => (
          <path key={`h${cy}`} d={coilArc(cy, true)} fill="none" stroke="#fff3b0" strokeWidth={1.6} strokeLinecap="round" opacity={0.9} />
        ))}
    </g>
  )
}

// --- UV sterilizer ------------------------------------------------------------
// After uv-lamp.png, standing upright: black caps, silver collar marked UV,
// quartz sleeve with a U-shaped lamp. A critical, usually passive element
// (short runs against bio-blooms), so while active it must catch the eye:
// a strong cyan glow, equal on both sides, flickering hard (instant
// bright/dim switch, 0.25 s cycle - `.aq-flicker` in AquariumInfoPanel.jsx).
// Local size 44 x 200 (plus the glow); cable stub on top, a red power LED
// in the top cap (lit while active).

const UV_PALETTES = {
  natural: { dark: '#24272b', metal: '#c4c9cf', metalDark: '#7d858e', text: '#24272b', glass: '#e4edf2', lampOff: '#b7c4cd', lampOn: '#f2fdff', ledOff: '#5a2424' },
  absent: { dark: '#c3cad3', metal: '#e9edf1', metalDark: '#cfd5dc', text: '#c3cad3', glass: '#f3f6f8', lampOff: '#dde2e7', lampOn: '#dde2e7', ledOff: '#dde2e7' },
  error: { dark: '#b23a3a', metal: '#f4c4c4', metalDark: '#e55353', text: '#b23a3a', glass: '#fbe6e6', lampOff: '#e58e8e', lampOn: '#e58e8e', ledOff: '#7a2424' },
}

export const UvSterilizer = ({ x, y, state }) => {
  const v = variantOf(state)
  const p = UV_PALETTES[v]
  const glowId = useId()
  const haloId = useId()
  const ledGlowId = useId()
  const on = state === 'active'
  const lamp = on ? p.lampOn : p.lampOff
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>UV sterilizer</title>
      <defs>
        {blurFilter(glowId, 5)}
        {blurFilter(haloId, 14)}
        {blurFilter(ledGlowId, 2.5)}
      </defs>
      {on && (
        <g className="aq-flicker">
          <ellipse cx={22} cy={122} rx={66} ry={92} fill="#4fd8ff" opacity={0.42} filter={`url(#${haloId})`} />
          <rect x={4} y={56} width={36} height={132} rx={18} fill="#38d0ff" opacity={0.8} filter={`url(#${glowId})`} />
        </g>
      )}
      <rect x={18} y={-10} width={8} height={12} rx={2} fill={p.dark} />
      <rect x={4} y={0} width={36} height={32} rx={6} fill={p.dark} />
      {/* power LED (2026-10-04): red while the lamp is active, dark otherwise */}
      {on && <circle cx={22} cy={16} r={7} fill="#ff2a2a" opacity={0.7} filter={`url(#${ledGlowId})`} />}
      <circle cx={22} cy={16} r={4} fill={on ? '#ff3b30' : p.ledOff} />
      {on && <circle cx={20.6} cy={14.6} r={1.2} fill="#ffd0cc" />}
      <rect x={6} y={30} width={32} height={32} fill={p.metal} />
      <rect x={6} y={30} width={7} height={32} fill="#fff" opacity={0.35} />
      <text x={22} y={51} textAnchor="middle" fontSize={12} fontWeight={800} fill={p.text}>
        UV
      </text>
      <rect x={9} y={60} width={26} height={124} rx={13} fill={p.glass} opacity={on ? 0.55 : 0.9} stroke={p.metalDark} strokeWidth={1} />
      <path d="M16 63 V170 A6 6 0 0 0 28 170 V63" fill="none" stroke={lamp} strokeWidth={4.5} strokeLinecap="round" />
      <rect x={6} y={180} width={32} height={20} rx={5} fill={p.dark} />
    </g>
  )
}

// --- Fertilizer channel: dosing pump + bottle ---------------------------------
// After the user's mockup images/plant-bottle-pump.png (2026-10-04): two
// separate elements per channel, each with its own state and errors.
// All pumps and bottles look alike - only the bottle's cap and spout take
// the channel's configured `capColor`. Local width 60 for both.

// Peristaltic dosing pump: black head with mounting ears and screws, clear
// round cover, white three-lobed rotor, two clear tubes up. While active
// the rotor turns green and spins (`.aq-spin` in AquariumInfoPanel.jsx).
// Local size 60 x 72.
const DOSER_PALETTES = {
  natural: { dark: '#24272b', screw: '#8d949c', cover: '#e8f1f6', coverEdge: '#aac0cc', tube: '#dfeef5', tubeEdge: '#4f6b7b', rotor: '#ffffff', rotorEdge: '#5b6b76' },
  absent: { dark: '#c3cad3', screw: '#dde2e7', cover: '#f3f6f8', coverEdge: '#dde2e7', tube: '#f3f6f8', tubeEdge: '#dde2e7', rotor: '#f6f8fa', rotorEdge: '#dde2e7' },
  error: { dark: '#b23a3a', screw: '#e58e8e', cover: '#fbe6e6', coverEdge: '#e58e8e', tube: '#fbe6e6', tubeEdge: '#e58e8e', rotor: '#ffffff', rotorEdge: '#e58e8e' },
}
const ROTOR = { cx: 30, cy: 45 }

export const DosingPump = ({ x, y, state }) => {
  const p = DOSER_PALETTES[variantOf(state)]
  const on = state === 'active'
  const rotor = on ? '#2eb85c' : p.rotor
  const rotorEdge = on ? '#1f8a45' : p.rotorEdge
  return (
    <g transform={`translate(${x} ${y})`}>
      {[14, 40].map((tx) => (
        <rect key={tx} x={tx} y={0} width={6} height={24} rx={2} fill={p.tube} stroke={p.tubeEdge} strokeWidth={1.5} />
      ))}
      {[22, 56].map((ey) => (
        <g key={ey}>
          <rect x={0} y={ey} width={60} height={12} rx={6} fill={p.dark} />
          <circle cx={5} cy={ey + 6} r={2.5} fill={p.screw} />
          <circle cx={55} cy={ey + 6} r={2.5} fill={p.screw} />
        </g>
      ))}
      <rect x={6} y={18} width={48} height={54} rx={10} fill={p.dark} />
      <circle cx={ROTOR.cx} cy={ROTOR.cy} r={20} fill={p.cover} stroke={p.coverEdge} strokeWidth={2} />
      <g transform={`translate(${ROTOR.cx} ${ROTOR.cy})`}>
        <g className={on ? 'aq-spin' : undefined}>
          {[-90, 30, 150].map((a) => (
            <circle
              key={a}
              cx={7.5 * Math.cos((a * Math.PI) / 180)}
              cy={7.5 * Math.sin((a * Math.PI) / 180)}
              r={7}
              fill={rotor}
              stroke={rotorEdge}
              strokeWidth={1}
            />
          ))}
          <circle r={4.5} fill={rotor} stroke={rotorEdge} strokeWidth={1} />
        </g>
      </g>
    </g>
  )
}

// Fertilizer bottle: spout and cap band in `capColor`, grey rings, black
// outline; inside, the fill height = level (0-100 %) colored by its zone
// (limits: warnLow / errLow); the fertilizer's short name and the volume
// in liters on the label. Light greys when not added, all reds on
// error; under the volume the estimated days until empty (`daysLeft`).
// Local size 66 x 160 (2026-10-04: widened from 60).
const BOTTLE_W = 66
const BOTTLE_BODY = 'M15 37 V40 Q4 46 4 60 V150 Q4 160 14 160 H52 Q62 160 62 150 V60 Q62 46 51 40 V37 Z'
const BOTTLE_FILL_TOP = 46
const BOTTLE_FILL_BOTTOM = 160
const FILL_COLORS = { green: '#2eb85c', yellow: '#f9b115', red: '#e55353' }

export const FertilizerBottle = ({ x, y, state, level, limits, capColor, fertilizer, volumeL, daysLeft }) => {
  const clipId = useId()
  const absent = state === 'absent'
  // Error (2026-10-04): the whole bottle in reds like the other elements -
  // not just the outline, which was too easy to miss.
  const error = state === 'error'
  const outline = absent ? '#c3cad3' : error ? '#c43c3c' : '#24272b'
  const ring = absent ? '#dde2e7' : error ? '#e07a7a' : '#7d858e'
  const cap = absent ? '#e3e7ec' : error ? '#e55353' : capColor
  const bodyBg = absent ? '#f6f8fa' : error ? '#f8d3d3' : '#f3f8fb'
  const lv = Math.min(100, Math.max(0, level ?? 0))
  const top = BOTTLE_FILL_BOTTOM - ((BOTTLE_FILL_BOTTOM - BOTTLE_FILL_TOP) * lv) / 100
  const levelColor = error ? '#d64545' : FILL_COLORS[zoneAt(lv, limits)]
  const text = absent ? '#c3cad3' : error ? '#7a1f1f' : '#24272b'
  const name = fertilizer ?? ''
  const nameSize = Math.min(20, 46 / Math.max(1, name.length * 0.6))
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <clipPath id={clipId}>
          <path d={BOTTLE_BODY} />
        </clipPath>
      </defs>
      <rect x={28} y={0} width={10} height={14} rx={2} fill={cap} stroke={outline} strokeWidth={1.5} />
      <rect x={19} y={12} width={28} height={8} rx={3} fill={ring} stroke={outline} strokeWidth={1.5} />
      <rect x={13} y={19} width={40} height={14} rx={4} fill={cap} stroke={outline} strokeWidth={1.5} />
      <rect x={15} y={32} width={36} height={5} fill={ring} stroke={outline} strokeWidth={1.5} />
      <path d={BOTTLE_BODY} fill={bodyBg} />
      {!absent && lv > 0 && (
        <rect x={0} y={top} width={BOTTLE_W} height={BOTTLE_FILL_BOTTOM - top} fill={levelColor} opacity={0.8} clipPath={`url(#${clipId})`} />
      )}
      <path d={BOTTLE_BODY} fill="none" stroke={outline} strokeWidth={2.5} strokeLinejoin="round" />
      <text x={BOTTLE_W / 2} y={94} textAnchor="middle" fontSize={nameSize} fontWeight={800} fill={text}>
        {name}
      </text>
      {volumeL != null && (
        <text x={BOTTLE_W / 2} y={114} textAnchor="middle" fontSize={14} fontWeight={700} fill={text}>
          {`${Number(volumeL).toFixed(2)}L`}
        </text>
      )}
      {/* estimated time until the bottle runs empty */}
      {daysLeft != null && (
        <text x={BOTTLE_W / 2} y={133} textAnchor="middle" fontSize={14} fontWeight={700} fill={text}>
          {`${Math.round(daysLeft)}d`}
        </text>
      )}
    </g>
  )
}

// --- Three-stage water filter -----------------------------------------------
// The whole shape after the user's images/water-filter-2.png (2026-10-04,
// cut-out version; its chrome faucet and stickers left out), scaled ~0.385
// and simplified: one wide white head - a top bar with dark fittings at
// both ends in front of a back plate - three dome caps with a small skirt,
// and straight housings with slightly rounded bottoms. The housings are
// see-through, showing the cartridges (after images/cartrige.png):
// 1 mechanical - white with a blue net, orange end seals; 2 softening -
// white pleated, two dark crimson end seals of the same shape; 3 carbon -
// dark grey mesh. Local size ~212 x 183; the refill line enters the back
// plate's right side around y 20.
const WATER_FILTER_PALETTES = {
  natural: {
    head: '#f1f4f7', headEdge: '#8a929a', fitting: '#4a4f56', glass: '#dcebf3', glassEdge: '#6b8494',
    netBg: '#f4f8fc', net: '#3f86d6', netCap: '#e0702c',
    pleatBg: '#f7f7f7', pleat: '#cfd3d8', pleatCap: '#9e1b3a',
    carbon: '#5a5f64', mesh: '#82888e',
  },
  absent: {
    head: '#f6f8fa', headEdge: '#dde2e7', fitting: '#dde2e7', glass: '#f3f6f8', glassEdge: '#dde2e7',
    netBg: '#f3f6f8', net: '#e3e7ec', netCap: '#e3e7ec',
    pleatBg: '#f3f6f8', pleat: '#e3e7ec', pleatCap: '#e3e7ec',
    carbon: '#e3e7ec', mesh: '#eef1f4',
  },
  error: {
    head: '#fbe6e6', headEdge: '#e58e8e', fitting: '#c43c3c', glass: '#fbe6e6', glassEdge: '#e55353',
    netBg: '#fbeaea', net: '#e07a7a', netCap: '#d65a5a',
    pleatBg: '#fbeaea', pleat: '#eab0b0', pleatCap: '#a83232',
    carbon: '#b84444', mesh: '#d46a6a',
  },
}
// Outline weight - bolder, in line with the rest of the panel (2026-10-04).
const FILTER_STROKE = 3
const FILTER_CENTERS = [38, 106, 174] // housing centers, evenly spaced
const HOUSING_HALF = 26 // housings 52 wide
const HOUSING_TOP = 50
const HOUSING_BOTTOM = 183
const housingPath = (c) =>
  `M${c - HOUSING_HALF} ${HOUSING_TOP} V${HOUSING_BOTTOM - 9} Q${c - HOUSING_HALF} ${HOUSING_BOTTOM} ${c - HOUSING_HALF + 9} ${HOUSING_BOTTOM} ` +
  `H${c + HOUSING_HALF - 9} Q${c + HOUSING_HALF} ${HOUSING_BOTTOM} ${c + HOUSING_HALF} ${HOUSING_BOTTOM - 9} V${HOUSING_TOP} Z`
const capPath = (c) => `M${c - 30} 43 V31 Q${c - 30} 10 ${c - 9} 10 H${c + 9} Q${c + 30} 10 ${c + 30} 31 V43 Z`
// Cartridge: 34 wide, its two end seals 36 wide.
const CART = { half: 17, top: 58, bottom: 176, seal: 8 }

export const WaterFilter = ({ x, y, state }) => {
  const p = WATER_FILTER_PALETTES[variantOf(state)]
  const netId = useId()
  const pleatsId = useId()
  const meshId = useId()
  const clipBase = useId()
  const seals = (c, color) => (
    <>
      <rect x={c - CART.half - 1} y={CART.top - 2} width={2 * CART.half + 2} height={CART.seal} rx={3} fill={color} />
      <rect x={c - CART.half - 1} y={CART.bottom - CART.seal + 2} width={2 * CART.half + 2} height={CART.seal} rx={3} fill={color} />
    </>
  )
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>Filter</title>
      <defs>
        <pattern id={netId} width={6} height={6} patternUnits="userSpaceOnUse">
          <path d="M0 0 L6 6 M6 0 L0 6" stroke={p.net} strokeWidth={1.1} />
        </pattern>
        <pattern id={pleatsId} width={4} height={10} patternUnits="userSpaceOnUse">
          <rect x={0} y={0} width={1.4} height={10} fill={p.pleat} />
        </pattern>
        <pattern id={meshId} width={7} height={7} patternUnits="userSpaceOnUse">
          <path d="M0 3.5 L3.5 0 L7 3.5 L3.5 7 Z" fill="none" stroke={p.mesh} strokeWidth={1} />
        </pattern>
        {FILTER_CENTERS.map((c, i) => (
          <clipPath key={c} id={`${clipBase}-${i}`}>
            <path d={housingPath(c)} />
          </clipPath>
        ))}
      </defs>
      {/* back plate */}
      <rect x={2} y={4} width={208} height={46} rx={10} fill={p.head} stroke={p.headEdge} strokeWidth={FILTER_STROKE} />
      {FILTER_CENTERS.map((c, i) => {
        const w = 2 * CART.half
        const cx = c - CART.half
        const h = CART.bottom - CART.top
        return (
          <g key={c}>
            <path d={housingPath(c)} fill={p.glass} opacity={0.5} />
            <g clipPath={`url(#${clipBase}-${i})`}>
              {i === 0 && (
                <>
                  <rect x={cx} y={CART.top} width={w} height={h} rx={3} fill={p.netBg} />
                  <rect x={cx} y={CART.top} width={w} height={h} fill={`url(#${netId})`} />
                  {seals(c, p.netCap)}
                </>
              )}
              {i === 1 && (
                <>
                  <rect x={cx} y={CART.top} width={w} height={h} rx={3} fill={p.pleatBg} />
                  <rect x={cx} y={CART.top} width={w} height={h} fill={`url(#${pleatsId})`} />
                  {seals(c, p.pleatCap)}
                </>
              )}
              {i === 2 && (
                <>
                  <rect x={cx} y={CART.top} width={w} height={h} rx={3} fill={p.carbon} />
                  <rect x={cx} y={CART.top} width={w} height={h} fill={`url(#${meshId})`} />
                </>
              )}
            </g>
            <path d={housingPath(c)} fill="none" stroke={p.glassEdge} strokeWidth={FILTER_STROKE} />
            <path d={`M${c - HOUSING_HALF + 6} ${HOUSING_TOP + 6} V${HOUSING_BOTTOM - 12}`} stroke="#fff" strokeWidth={3.5} strokeLinecap="round" opacity={0.6} />
            {/* dome cap + skirt */}
            <path d={capPath(c)} fill={p.head} stroke={p.headEdge} strokeWidth={FILTER_STROKE} />
            <rect x={c - 32} y={41} width={64} height={9} rx={3} fill={p.head} stroke={p.headEdge} strokeWidth={FILTER_STROKE} />
          </g>
        )
      })}
      {/* top bar with dark fittings at both ends */}
      <rect x={0} y={1} width={212} height={9} rx={4.5} fill={p.head} stroke={p.headEdge} strokeWidth={FILTER_STROKE} />
      <rect x={-4} y={0} width={7} height={11} rx={2} fill={p.fitting} />
      <rect x={209} y={0} width={7} height={11} rx={2} fill={p.fitting} />
    </g>
  )
}

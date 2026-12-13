import React, { useId } from 'react'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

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
      <title>{t('Bio-filter')}</title>
      <defs>
        <clipPath id={clipId}>
          <rect x={SECTION.x} y={SECTION.tops[0]} width={SECTION.w} height={SECTION.tops[2] + SECTION.h - SECTION.tops[0]} />
        </clipPath>
      </defs>
      {/* hose adapter on top of the lid (REFACTORING.png) */}
      <path d="M33 8 V1.5 Q33 -1.5 36 -1.5 H84 Q87 -1.5 87 1.5 V8 Z" fill={p.lid} />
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
// panel), base (no carrying handle since REFACTORING.png). Error: the whole
// pump red. Local size 190 x 120 (outlet pipe top at y 4).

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
      <title>{t('Pump')}</title>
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
      <rect x={78} y={30} width={10} height={82} rx={3} fill={p.dark} />
    </g>
  )
}

// --- Spiral heater -----------------------------------------------------------
// After spiral heater.png; top redrawn by the user in REFACTORING.png
// (2026-10-04) in the UV sterilizer's style: a black rounded cap with a
// red power LED (lit while heating), then two rods and the coil. Grey coil
// when idle; glowing orange with a soft heat halo and one small wavy ray
// per side while active. Local size 72 x 140 (center x 36).

const HEATER_PALETTES = {
  idle: { cap: '#24272b', cable: '#24272b', coil: '#9aa0a6', coilBack: '#7b828a', ledOff: '#5a2424' },
  hot: { cap: '#24272b', cable: '#24272b', coil: '#ffb02e', coilBack: '#e0531a', ledOff: '#5a2424' },
  absent: { cap: '#c3cad3', cable: '#c3cad3', coil: '#d5dbe1', coilBack: '#c3cad3', ledOff: '#dde2e7' },
  error: { cap: '#b23a3a', cable: '#b23a3a', coil: '#e55353', coilBack: '#b23a3a', ledOff: '#7a2424' },
}
const COILS = [93, 106, 119, 132]
const COIL = { cx: 36, rx: 33, ry: 6.5 }

export const SpiralHeater = ({ x, y, state }) => {
  const key = state === 'absent' ? 'absent' : state === 'error' ? 'error' : state === 'active' ? 'hot' : 'idle'
  const p = HEATER_PALETTES[key]
  const glowId = useId()
  const ledGlowId = useId()
  const hot = key === 'hot'
  const left = COIL.cx - COIL.rx
  const right = COIL.cx + COIL.rx
  const coilArc = (cy, front) => `M${left} ${cy} A${COIL.rx} ${COIL.ry} 0 0 ${front ? 0 : 1} ${right} ${cy}`
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>{t('Heater')}</title>
      <defs>
        {blurFilter(glowId, 9)}
        {blurFilter(ledGlowId, 2.5)}
      </defs>
      {hot && (
        <g>
          {/* heat radiation: a wide soft halo plus one small wavy ray per side */}
          <ellipse cx={COIL.cx} cy={110} rx={66} ry={50} fill="#ff8a1f" opacity={0.4} filter={`url(#${glowId})`} />
          <ellipse cx={COIL.cx} cy={112} rx={44} ry={30} fill="#ffb02e" opacity={0.45} filter={`url(#${glowId})`} />
          <path d="M-10 100 q-5 5 0 10 t0 10 M82 100 q5 5 0 10 t0 10" fill="none" stroke="#ff8a1f" strokeWidth={2.5} strokeLinecap="round" opacity={0.7} />
        </g>
      )}
      {/* rods - drawn first, so they come out from under the cap (as if
          sealed into it from below) */}
      <path d={`M30 51 V${COILS[0]} M42 51 V${COILS[0] - 4}`} stroke={p.coil} strokeWidth={5} strokeLinecap="round" />
      {/* cable + black cap with the power LED */}
      <rect x={32} y={0} width={8} height={12} rx={2} fill={p.cable} />
      <rect x={21} y={11} width={30} height={40} rx={6} fill={p.cap} />
      {hot && <circle cx={36} cy={30} r={7} fill="#ff2a2a" opacity={0.7} filter={`url(#${ledGlowId})`} />}
      <circle cx={36} cy={30} r={4} fill={hot ? '#ff3b30' : p.ledOff} />
      {hot && <circle cx={34.6} cy={28.6} r={1.2} fill="#ffd0cc" />}
      {/* coil: back halves darker, front halves on top */}
      {COILS.map((cy) => (
        <path key={`b${cy}`} d={coilArc(cy, false)} fill="none" stroke={p.coilBack} strokeWidth={4.5} strokeLinecap="round" />
      ))}
      {COILS.map((cy) => (
        <path key={`f${cy}`} d={coilArc(cy, true)} fill="none" stroke={p.coil} strokeWidth={5.5} strokeLinecap="round" />
      ))}
      {hot &&
        COILS.map((cy) => (
          <path key={`h${cy}`} d={coilArc(cy, true)} fill="none" stroke="#fff3b0" strokeWidth={1.6} strokeLinecap="round" opacity={0.9} />
        ))}
    </g>
  )
}

// --- UV sterilizer ------------------------------------------------------------
// Proportions from the user's mockup uv-lamp-2.png (2026-10-06), measured
// in mockup pixels and scaled by the same factor as the dosing pumps
// (~0.75 scene units per pixel): a long thin cable tail on top, the
// rubber strain-relief sleeve, the black cap (top radii only) with the
// red power LED, a silver collar marked UV (gray outline on both sides),
// and the quartz sleeve - square top under the collar, a plain round U
// bend at the bottom, no bottom cap - holding a U-shaped lamp.
// A critical, usually passive element (short runs against bio-blooms), so
// while active it must catch the eye: a strong cyan glow around the glass
// flickering hard (instant bright/dim switch, 0.25 s cycle -
// `.aq-flicker`), LED lit.
// Local width UV_WIDTH (center UV_WIDTH / 2); height UV_GLASS_TOP +
// glassLen - the panel sets glassLen so the glass ends on the bottles'
// bottom line.

const UV_PALETTES = {
  natural: { dark: '#24272b', metal: '#c4c9cf', metalDark: '#7d858e', text: '#24272b', glass: '#e4edf2', lampOff: '#b7c4cd', lampOn: '#f2fdff', ledOff: '#5a2424' },
  absent: { dark: '#c3cad3', metal: '#e9edf1', metalDark: '#cfd5dc', text: '#c3cad3', glass: '#f3f6f8', lampOff: '#dde2e7', lampOn: '#dde2e7', ledOff: '#dde2e7' },
  error: { dark: '#b23a3a', metal: '#f4c4c4', metalDark: '#e55353', text: '#b23a3a', glass: '#fbe6e6', lampOff: '#e58e8e', lampOn: '#e58e8e', ledOff: '#7a2424' },
}
// Part sizes (scene units), top to bottom.
const UV_PARTS = {
  cable: { w: 6.8, h: 15.4 },
  sleeve: { w: 13.9, h: 18.7 },
  cap: { w: 35.8, h: 39.4, r: 3.8 },
  collar: { w: 34.7, h: 31.9 },
  glass: { w: 30.1 },
  // U lamp: legs this far from the center, tube width
  lamp: { offset: 5.6, w: 4.4 },
}
export const UV_WIDTH = UV_PARTS.cap.w
const UV_CAP_TOP = UV_PARTS.cable.h + UV_PARTS.sleeve.h
const UV_COLLAR_TOP = UV_CAP_TOP + UV_PARTS.cap.h
export const UV_GLASS_TOP = UV_COLLAR_TOP + UV_PARTS.collar.h

export const UvSterilizer = ({ x, y, state, glassLen = 186.4 }) => {
  const v = variantOf(state)
  const p = UV_PALETTES[v]
  const glowId = useId()
  const haloId = useId()
  const ledGlowId = useId()
  const on = state === 'active'
  const lamp = on ? p.lampOn : p.lampOff
  const cx = UV_WIDTH / 2
  const { cable, sleeve, cap, collar, glass } = UV_PARTS
  const collarX = cx - collar.w / 2
  const glassX = cx - glass.w / 2
  const glassR = glass.w / 2
  const glassBottom = UV_GLASS_TOP + glassLen
  const ledY = UV_CAP_TOP + cap.h * 0.48
  // the bend keeps the same gap to the glass as the legs at the sides
  // (AQUARIUM V3.png, 2026-10-10) - one even channel all along the sleeve
  const sideGap = glassR - UV_PARTS.lamp.offset - UV_PARTS.lamp.w / 2
  const lampBendY = glassBottom - sideGap - UV_PARTS.lamp.w / 2 - UV_PARTS.lamp.offset
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>{t('UV sterilizer')}</title>
      <defs>
        {blurFilter(glowId, 5)}
        {blurFilter(haloId, 14)}
        {blurFilter(ledGlowId, 2.5)}
      </defs>
      {on && (
        <g className="aq-flicker">
          <ellipse cx={cx} cy={UV_GLASS_TOP + glassLen / 2} rx={glass.w / 2 + 37} ry={glassLen * 0.7} fill="#4fd8ff" opacity={0.42} filter={`url(#${haloId})`} />
          <rect
            x={glassX - 3}
            y={UV_GLASS_TOP - 3}
            width={glass.w + 6}
            height={glassLen + 6}
            rx={glassR + 3}
            fill="#38d0ff"
            opacity={0.8}
            filter={`url(#${glowId})`}
          />
        </g>
      )}
      {/* cable tail, then the rubber strain-relief sleeve */}
      <rect x={cx - cable.w / 2} y={0} width={cable.w} height={cable.h + 0.5} rx={1} fill={p.dark} />
      <rect x={cx - sleeve.w / 2} y={cable.h} width={sleeve.w} height={sleeve.h + 0.5} rx={1.5} fill={p.dark} />
      {/* black cap with the power LED - rounded on top only */}
      <path
        d={`M0 ${UV_COLLAR_TOP} V${UV_CAP_TOP + cap.r} Q0 ${UV_CAP_TOP} ${cap.r} ${UV_CAP_TOP} H${cap.w - cap.r} Q${cap.w} ${UV_CAP_TOP} ${cap.w} ${UV_CAP_TOP + cap.r} V${UV_COLLAR_TOP} Z`}
        fill={p.dark}
      />
      {on && <circle cx={cx} cy={ledY} r={7} fill="#ff2a2a" opacity={0.7} filter={`url(#${ledGlowId})`} />}
      <circle cx={cx} cy={ledY} r={4} fill={on ? '#ff3b30' : p.ledOff} />
      {on && <circle cx={cx - 1.4} cy={ledY - 1.4} r={1.2} fill="#ffd0cc" />}
      {/* collar */}
      <rect x={collarX} y={UV_COLLAR_TOP} width={collar.w} height={collar.h} fill={p.metal} />
      <rect x={collarX} y={UV_COLLAR_TOP} width={collar.w * 0.21} height={collar.h} fill="#fff" opacity={0.35} />
      {/* outline on both sides of the collar - the sleeve's stroke color and width */}
      <path
        d={`M${collarX + 0.5} ${UV_COLLAR_TOP} V${UV_GLASS_TOP} M${collarX + collar.w - 0.5} ${UV_COLLAR_TOP} V${UV_GLASS_TOP}`}
        stroke={p.metalDark}
        strokeWidth={1}
      />
      <text x={cx} y={UV_COLLAR_TOP + collar.h * 0.55 + 3.8} textAnchor="middle" fontSize={11} fontWeight={800} fill={p.text}>
        UV
      </text>
      {/* quartz sleeve: square top under the collar, a plain U bend at the bottom */}
      <path
        d={`M${glassX} ${UV_GLASS_TOP} H${glassX + glass.w} V${glassBottom - glassR} A${glassR} ${glassR} 0 0 1 ${glassX} ${glassBottom - glassR} Z`}
        fill={p.glass}
        opacity={on ? 0.55 : 0.9}
        stroke={p.metalDark}
        strokeWidth={1}
      />
      <path
        d={`M${cx - UV_PARTS.lamp.offset} ${UV_GLASS_TOP + 2} V${lampBendY} A${UV_PARTS.lamp.offset} ${UV_PARTS.lamp.offset} 0 0 0 ${cx + UV_PARTS.lamp.offset} ${lampBendY} V${UV_GLASS_TOP + 2}`}
        fill="none"
        stroke={lamp}
        strokeWidth={UV_PARTS.lamp.w}
        strokeLinecap="round"
      />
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

// --- Internal filter ----------------------------------------------------------
// After images/internal-filter.jpg, mirrored (AQUARIUM V9.png,
// AGENTS_TO_DO.md 2026-10-15): the pump head on top with the dosing
// pumps' round rotor laid over it (green and spinning - faster than the
// dosing pumps', `.aq-spin-fast` - while it runs), the
// outlet nozzle on the left, the ribbed media body, a base. Unlike the
// other equipment it is not drawn when not installed (the caller leaves
// it out). Local size 60 x 130.
const INTERNAL_PALETTES = {
  natural: { head: '#4a5057', headLight: '#5f666e', tab: '#3a3f45', neck: '#7d868f', cap: '#6b747c', body: '#8d969e', rib: '#5f6870', base: '#636c74' },
  error: { head: '#b23a3a', headLight: '#c95454', tab: '#9a2f2f', neck: '#e58e8e', cap: '#d65a5a', body: '#f4c4c4', rib: '#d97373', base: '#d65a5a' },
}
export const INTERNAL_FILTER_SIZE = { w: 60, h: 130 }
const INTERNAL_ROTOR = { cx: 30, cy: 17 }

export const InternalFilter = ({ x, y, state }) => {
  const p = INTERNAL_PALETTES[state === 'error' ? 'error' : 'natural']
  const d = DOSER_PALETTES[variantOf(state)]
  const on = state === 'active'
  const rotor = on ? '#2eb85c' : d.rotor
  const rotorEdge = on ? '#1f8a45' : d.rotorEdge
  return (
    <g transform={`translate(${x} ${y})`}>
      {/* the outlet nozzle (left) and the head's side tabs (right) */}
      <rect x={1} y={37} width={18} height={8} rx={1.5} fill={p.tab} />
      <rect x={50} y={5} width={6} height={10} rx={1.5} fill={p.tab} />
      <rect x={50} y={19} width={6} height={10} rx={1.5} fill={p.tab} />
      <rect x={7} y={0} width={46} height={34} rx={4} fill={p.head} />
      <rect x={9} y={2} width={42} height={5} rx={2.5} fill={p.headLight} />
      <rect x={18} y={34} width={24} height={9} fill={p.neck} />
      <rect x={14} y={43} width={32} height={7} rx={1.5} fill={p.cap} />
      <rect x={10} y={50} width={40} height={8} rx={2} fill={p.cap} />
      <rect x={12} y={58} width={36} height={60} fill={p.body} />
      {Array.from({ length: 14 }, (_, i) => (
        <line key={i} x1={14} y1={61.5 + i * 4} x2={46} y2={61.5 + i * 4} stroke={p.rib} strokeWidth={1.6} />
      ))}
      <rect x={9} y={118} width={42} height={12} rx={2} fill={p.base} />
      {/* the dosing pumps' rotor, smaller, over the head */}
      <circle cx={INTERNAL_ROTOR.cx} cy={INTERNAL_ROTOR.cy} r={13.5} fill={d.cover} stroke={d.coverEdge} strokeWidth={1.5} />
      <g transform={`translate(${INTERNAL_ROTOR.cx} ${INTERNAL_ROTOR.cy})`}>
        <g className={on ? 'aq-spin-fast' : undefined}>
          {[-90, 30, 150].map((a) => (
            <circle
              key={a}
              cx={5 * Math.cos((a * Math.PI) / 180)}
              cy={5 * Math.sin((a * Math.PI) / 180)}
              r={4.7}
              fill={rotor}
              stroke={rotorEdge}
              strokeWidth={0.8}
            />
          ))}
          <circle r={3} fill={rotor} stroke={rotorEdge} strokeWidth={0.8} />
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

// `sx` / `sy` - drawing scales (REFACTORING.png made the bottle taller than
// wide): shapes are scaled, the label text is not - only placed.
export const FertilizerBottle = ({ x, y, state, level, limits, capColor, fertilizer, volumeL, daysLeft, sx = 1, sy = 1 }) => {
  const clipId = useId()
  const absent = state === 'absent'
  // Error (2026-10-04): the whole bottle in reds like the other elements -
  // not just the outline, which was too easy to miss.
  const error = state === 'error'
  const outline = absent ? '#c3cad3' : error ? '#c43c3c' : '#24272b'
  const bodyOutline = absent ? '#c3cad3' : error ? '#c43c3c' : '#6b7480'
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
      <g transform={`scale(${sx} ${sy})`}>
      <rect x={28} y={0} width={10} height={14} rx={2} fill={cap} stroke={outline} strokeWidth={1.5} />
      <rect x={19} y={12} width={28} height={8} rx={3} fill={ring} stroke={outline} strokeWidth={1.5} />
      <rect x={13} y={19} width={40} height={14} rx={4} fill={cap} stroke={outline} strokeWidth={1.5} />
      <rect x={15} y={32} width={36} height={5} fill={ring} stroke={outline} strokeWidth={1.5} />
      <path d={BOTTLE_BODY} fill={bodyBg} />
      {!absent && lv > 0 && (
        <rect x={0} y={top} width={BOTTLE_W} height={BOTTLE_FILL_BOTTOM - top} fill={levelColor} opacity={0.8} clipPath={`url(#${clipId})`} />
      )}
      {/* the body's outline lighter than the cap parts' (2026-10-04) */}
      <path d={BOTTLE_BODY} fill="none" stroke={bodyOutline} strokeWidth={2.5} strokeLinejoin="round" />
      </g>
      <text x={(BOTTLE_W / 2) * sx} y={94 * sy} textAnchor="middle" fontSize={nameSize * sx} fontWeight={800} fill={text}>
        {name}
      </text>
      {volumeL != null && (
        <text x={(BOTTLE_W / 2) * sx} y={114 * sy} textAnchor="middle" fontSize={14 * sx} fontWeight={700} fill={text}>
          {`${Number(volumeL).toFixed(2)}L`}
        </text>
      )}
      {/* estimated time until the bottle runs empty */}
      {daysLeft != null && (
        <text x={(BOTTLE_W / 2) * sx} y={133 * sy} textAnchor="middle" fontSize={14 * sx} fontWeight={700} fill={text}>
          {`${Math.round(daysLeft)}d`}
        </text>
      )}
    </g>
  )
}

// --- Three-stage water filter -----------------------------------------------
// The whole shape after the user's images/water-filter-2.png (2026-10-04,
// cut-out version; its chrome faucet and stickers left out), simplified:
// one wide white head - a back plate (the top bar in front of it was
// dropped, images/filter-1.png 2026-10-11) - three dome caps with a small
// skirt, and straight see-through housings with slightly
// rounded bottoms. AQUARIUM V3.png (2026-10-10): three separate cartridges,
// each its own resource like a fertilizer bottle - filled to the share of
// its liters left, green/yellow/red by its zone, labeled with its name,
// liters and days left; no dark fittings at the bar ends.
// Local size ~212 x 184; the lines enter the head at mid-height of the
// back plate (FILTER_INLET.y): the refill line on its right side, the
// supply gauge's line on its left. `sx` / `sy` - drawing scales (shapes only, the
// labels are placed, not scaled - as FertilizerBottle).
const WATER_FILTER_PALETTES = {
  natural: { head: '#f1f4f7', headEdge: '#8a929a', glass: '#dcebf3', glassEdge: '#6b8494', cartridge: '#f3f8fb', text: '#24272b' },
  absent: { head: '#f6f8fa', headEdge: '#dde2e7', glass: '#f3f6f8', glassEdge: '#dde2e7', cartridge: '#f6f8fa', text: '#c3cad3' },
  error: { head: '#fbe6e6', headEdge: '#e58e8e', glass: '#fbe6e6', glassEdge: '#e55353', cartridge: '#f8d3d3', text: '#7a1f1f' },
}
// Outline weight - bolder, in line with the rest of the panel (2026-10-04).
const FILTER_STROKE = 3
const FILTER_CENTERS = [38, 106, 174] // housing centers, evenly spaced
const HOUSING_HALF = 26 // housings 52 wide
const HOUSING_TOP = 50
const HOUSING_BOTTOM = 183
// back plate y 4..50 -> lines at its middle
export const FILTER_INLET = { x: 211, y: 27 }
// The drawing's outer edges incl. the outlines: the back plate's left / top /
// right, the housings' bottom.
export const WATER_FILTER_BOX = { left: 2 - FILTER_STROKE / 2, top: 4 - FILTER_STROKE / 2, right: 210 + FILTER_STROKE / 2, bottom: HOUSING_BOTTOM + FILTER_STROKE / 2 }
const housingPath = (c) =>
  `M${c - HOUSING_HALF} ${HOUSING_TOP} V${HOUSING_BOTTOM - 9} Q${c - HOUSING_HALF} ${HOUSING_BOTTOM} ${c - HOUSING_HALF + 9} ${HOUSING_BOTTOM} ` +
  `H${c + HOUSING_HALF - 9} Q${c + HOUSING_HALF} ${HOUSING_BOTTOM} ${c + HOUSING_HALF} ${HOUSING_BOTTOM - 9} V${HOUSING_TOP} Z`
const capPath = (c) => `M${c - 30} 43 V31 Q${c - 30} 10 ${c - 9} 10 H${c + 9} Q${c + 30} 10 ${c + 30} 31 V43 Z`
// Cartridge inside its housing: 36 wide.
const CART = { half: 18, top: 56, bottom: 177, r: 3 }

// `cartridges` - [{ name, state, value (% left), limits, leftL, daysLeft }]
// by position (absent/missing = a light placeholder).
export const WaterFilter = ({ x, y, state, cartridges = [], sx = 1, sy = 1 }) => {
  const p = WATER_FILTER_PALETTES[variantOf(state)]
  const clipBase = useId()
  // one name size for all three, fitted to the longest name
  const labelWidth = 2 * CART.half * sx - 6
  const longest = Math.max(1, ...cartridges.map((c) => (c?.name ?? '').length))
  const nameSize = Math.min(15, labelWidth / (longest * 0.62))
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>{t('Filter')}</title>
      <g transform={`scale(${sx} ${sy})`}>
        <defs>
          {FILTER_CENTERS.map((c, i) => (
            <clipPath key={c} id={`${clipBase}-${i}`}>
              <rect x={c - CART.half} y={CART.top} width={2 * CART.half} height={CART.bottom - CART.top} rx={CART.r} />
            </clipPath>
          ))}
        </defs>
        {/* back plate */}
        <rect x={2} y={4} width={208} height={46} rx={10} fill={p.head} stroke={p.headEdge} strokeWidth={FILTER_STROKE} />
        {FILTER_CENTERS.map((c, i) => {
          const cart = cartridges[i]
          const absent = !cart || cart.state === 'absent'
          const error = cart?.state === 'error'
          const lv = Math.min(100, Math.max(0, cart?.value ?? 0))
          const h = CART.bottom - CART.top
          const top = CART.bottom - (h * lv) / 100
          const fill = error ? '#d64545' : FILL_COLORS[zoneAt(lv, cart?.limits ?? {})]
          return (
            <g key={c}>
              <path d={housingPath(c)} fill={p.glass} opacity={0.5} />
              <rect x={c - CART.half} y={CART.top} width={2 * CART.half} height={h} rx={CART.r} fill={absent ? p.head : p.cartridge} />
              {!absent && cart.value != null && lv > 0 && (
                <rect x={c - CART.half} y={top} width={2 * CART.half} height={CART.bottom - top} fill={fill} opacity={0.8} clipPath={`url(#${clipBase}-${i})`} />
              )}
              <rect x={c - CART.half} y={CART.top} width={2 * CART.half} height={h} rx={CART.r} fill="none" stroke={absent ? p.headEdge : '#24272b'} strokeWidth={1.5} />
              <path d={housingPath(c)} fill="none" stroke={p.glassEdge} strokeWidth={FILTER_STROKE} />
              <path d={`M${c - HOUSING_HALF + 4} ${HOUSING_TOP + 6} V${HOUSING_BOTTOM - 12}`} stroke="#fff" strokeWidth={2.5} strokeLinecap="round" opacity={0.6} />
              {/* dome cap + skirt */}
              <path d={capPath(c)} fill={p.head} stroke={p.headEdge} strokeWidth={FILTER_STROKE} />
              <rect x={c - 32} y={41} width={64} height={9} rx={3} fill={p.head} stroke={p.headEdge} strokeWidth={FILTER_STROKE} />
            </g>
          )
        })}
      </g>
      {/* labels, as on the fertilizer bottles */}
      {FILTER_CENTERS.map((c, i) => {
        const cart = cartridges[i]
        if (!cart) return null
        const absent = cart.state === 'absent'
        const text = absent ? WATER_FILTER_PALETTES.absent.text : cart.state === 'error' ? WATER_FILTER_PALETTES.error.text : p.text
        const mid = (CART.top + CART.bottom) / 2
        return (
          <g key={c} fill={text} fontWeight={700} textAnchor="middle">
            <text x={c * sx} y={(mid - 22) * sy} fontSize={nameSize} fontWeight={800}>
              {cart.name}
            </text>
            {cart.leftL != null && (
              <text x={c * sx} y={mid * sy} fontSize={Math.min(13, labelWidth / 3.3)}>
                {`${Math.max(0, Math.round(cart.leftL))}L`}
              </text>
            )}
            {cart.daysLeft != null && (
              <text x={c * sx} y={(mid + 20) * sy} fontSize={13}>
                {`${Math.max(0, Math.round(cart.daysLeft))}d`}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
}

// --- Gas diffuser -----------------------------------------------------------
// Pressed-stone air/CO2 diffuser at the end of a gas line (REFACTORING.png,
// 2026-10-04): a small cylinder with a lighter top, a speckled "pressed
// grain" texture, a short dark nozzle below where the line joins. `color` -
// the stone's own color (blue for O2, grey for CO2). Natural colors active
// and inactive, light greys when not added, reds on error. Local size
// 29 x 45; the nozzle's bottom (line joint) at (14.5, 45).
export const DIFFUSER_SIZE = { w: 29, h: 45 }
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v * k)))
  return `rgb(${ch((n >> 16) & 255)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`
}
const GRAIN = (() => {
  const rnd = sequence(23)
  return Array.from({ length: 60 }, () => ({ x: 1.5 + rnd() * 26, y: 5 + rnd() * 25, light: rnd() > 0.5 }))
})()
// grain dots inside the top ellipse (center 14.5, 4; radii 14.5 x 4)
const GRAIN_TOP = (() => {
  const rnd = sequence(31)
  const out = []
  while (out.length < 18) {
    const gx = 1.5 + rnd() * 26
    const gy = 1 + rnd() * 6
    if (((gx - 14.5) / 13) ** 2 + ((gy - 4) / 3) ** 2 < 1) out.push({ x: gx, y: gy, light: rnd() > 0.5 })
  }
  return out
})()
export const Diffuser = ({ x, y, state, color }) => {
  const v = variantOf(state)
  const base = v === 'absent' ? '#e3e7ec' : v === 'error' ? '#e57373' : color
  const clipId = useId()
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={3} width={29} height={28} rx={3} />
        </clipPath>
      </defs>
      <rect x={10} y={30} width={9} height={15} rx={2} fill={v === 'absent' ? '#c3cad3' : v === 'error' ? '#b23a3a' : '#2b2f36'} />
      <rect x={0} y={3} width={29} height={28} rx={3} fill={base} stroke={shade(base, 0.6)} strokeWidth={1.5} />
      <g clipPath={`url(#${clipId})`}>
        {GRAIN.map((g, i) => (
          <circle key={i} cx={g.x} cy={g.y} r={0.9} fill={g.light ? shade(base, 1.35) : shade(base, 0.7)} />
        ))}
      </g>
      <ellipse cx={14.5} cy={4} rx={14.5} ry={4} fill={shade(base, 1.25)} stroke={shade(base, 0.6)} strokeWidth={1.5} />
      {/* the top surface is pressed stone too */}
      {GRAIN_TOP.map((g, i) => (
        <circle key={`t${i}`} cx={g.x} cy={g.y} r={0.8} fill={g.light ? shade(base, 1.5) : shade(base, 0.8)} />
      ))}
    </g>
  )
}


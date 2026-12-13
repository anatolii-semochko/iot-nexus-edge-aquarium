import React, { useId } from 'react'

// Dynamic power-level icons for the Control tab's live power numbers
// (AGENTS_TO_DO.md 2026-09-27). Own vector drawings in the style of the
// user's two reference images (light-bulb-power-level-icon.jpg - a flat
// bulb filling with yellow from the neck up, rays only when full;
// plant-circles-set-two.avif - a sprout in a ring, green vs dark), with
// 10 fill levels instead of the reference's 4. Both icons scale with the
// surrounding font (`height: 1em` by default), so they always match the
// number they stand next to and each other.

export const POWER_LEVEL_STEPS = 10

// 0..POWER_LEVEL_STEPS. Any non-zero power shows at least one step, so a
// dim light never reads as "off".
export const powerLevel = (value, ceiling, steps = POWER_LEVEL_STEPS) => {
  if (!(value > 0) || !(ceiling > 0)) return 0
  return Math.min(steps, Math.max(1, Math.round((value / ceiling) * steps)))
}

const BULB_YELLOW = '#ffd000'
const BULB_GLASS = '#ececec'
const BULB_BASE = '#a6a6a6'
const BULB_BASE_LIGHT = '#c9c9c9'
const BULB_TIP = '#444'

// Glass outline: a circle (center 50,45 r 30) narrowing into the neck.
const GLASS_PATH = 'M35 86 L65 86 C65 76 69 70 74 63 A30 30 0 1 0 26 63 C31 70 35 76 35 86 Z'
const GLASS_TOP = 15
const GLASS_BOTTOM = 86

// Rays over the top half, drawn only at full power (as in the reference).
const rays = [-165, -140, -115, -90, -65, -40, -15].map((deg) => {
  const rad = (deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return { x1: 50 + 37 * cos, y1: 45 + 37 * sin, x2: 50 + 46 * cos, y2: 45 + 46 * sin }
})

export const LightBulbLevelIcon = ({ level, steps = POWER_LEVEL_STEPS, height = '1em', title }) => {
  const clipId = useId()
  const fillTop = GLASS_BOTTOM - ((GLASS_BOTTOM - GLASS_TOP) * level) / steps
  const full = level >= steps
  return (
    <svg
      viewBox="0 -6 100 116"
      style={{ height, width: 'auto', display: 'block', overflow: 'visible' }}
      role="img"
    >
      {title && <title>{title}</title>}
      <defs>
        <clipPath id={clipId}>
          <path d={GLASS_PATH} />
        </clipPath>
      </defs>
      {full &&
        rays.map((r, i) => (
          <line key={i} {...r} stroke={BULB_YELLOW} strokeWidth="4" strokeLinecap="round" />
        ))}
      <path d={GLASS_PATH} fill={full ? BULB_YELLOW : BULB_GLASS} />
      {level > 0 && !full && (
        <g clipPath={`url(#${clipId})`}>
          {/* Liquid-like fill with a gently waved surface. */}
          <path
            d={`M10 ${fillTop} C32 ${fillTop - 4} 58 ${fillTop - 4} 90 ${fillTop + 3} L90 95 L10 95 Z`}
            fill={BULB_YELLOW}
          />
        </g>
      )}
      {/* Filament - a translucent dark tint reads darker yellow on the
          fill and darker grey on the glass, like the reference. */}
      <g fill="none" stroke="rgba(0,0,0,0.09)" strokeWidth="3.5" strokeLinecap="round">
        <path d="M43 86 V62 M57 86 V62 M39 62 H61" />
        <circle cx="43" cy="57" r="5" />
        <circle cx="57" cy="57" r="5" />
      </g>
      <ellipse
        cx="37"
        cy="30"
        rx="8"
        ry="4.5"
        transform="rotate(-35 37 30)"
        fill="#fff"
        opacity="0.6"
      />
      <rect x="31" y="86" width="38" height="6" rx="1.5" fill={BULB_BASE} />
      <rect x="33" y="92" width="34" height="2.5" fill={BULB_BASE_LIGHT} />
      <rect x="33" y="94.5" width="34" height="4.5" rx="1" fill={BULB_BASE} />
      <rect x="35" y="99" width="30" height="2.5" fill={BULB_BASE_LIGHT} />
      <rect x="35" y="101.5" width="30" height="3.5" rx="1" fill={BULB_BASE} />
      <path d="M44 105 H56 A6 5 0 0 1 44 105 Z" fill={BULB_TIP} />
    </svg>
  )
}

const PLANT_GREEN = 'rgb(46, 184, 92)'
const PLANT_INACTIVE = '#9aa0a6'
const RING_OUTER_TOP = 3
const RING_OUTER_BOTTOM = 97

// Sprout in a ring - drawn once, then painted twice: grey everywhere,
// green clipped to the bottom `level/steps` of the ring's full height.
const PlantShapes = ({ color }) => (
  <g>
    <circle cx="50" cy="50" r="43.5" fill="none" stroke={color} strokeWidth="7" />
    <path d="M22 79 Q50 63 78 79 Q50 86 22 79 Z" fill={color} />
    <path d="M47.6 75 L47.6 42 Q50 37 52.4 42 L52.4 75 Z" fill={color} />
    <path d="M50 16 C63 25 63 41 51.5 48 C39 41 37 25 50 16 Z" fill={color} />
    <path d="M48 59 C40 47 26 46 19 50 C27 61 40 63 48 59 Z" fill={color} />
    <path d="M52 56 C60 44 74 43 81 47 C73 58 60 60 52 56 Z" fill={color} />
  </g>
)

export const PlantLevelIcon = ({ level, steps = POWER_LEVEL_STEPS, height = '1em', title }) => {
  const clipId = useId()
  const fillTop = RING_OUTER_BOTTOM - ((RING_OUTER_BOTTOM - RING_OUTER_TOP) * level) / steps
  return (
    <svg viewBox="0 0 100 100" style={{ height, width: 'auto', display: 'block' }} role="img">
      {title && <title>{title}</title>}
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y={fillTop} width="100" height={100 - fillTop} />
        </clipPath>
      </defs>
      <PlantShapes color={PLANT_INACTIVE} />
      {level > 0 && (
        <g clipPath={`url(#${clipId})`}>
          <PlantShapes color={PLANT_GREEN} />
        </g>
      )}
    </svg>
  )
}

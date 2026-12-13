import React from 'react'
import { Svg } from './controlIcons'
import { SUN_YELLOW } from './panelTheme'

// The Service -> Control cards' small icons (AGENTS_TO_DO.md 2026-10-12) -
// the control panel's line style (controlIcons.jsx: 32x32, one stroke,
// `currentColor`).

// The schedule icon pairs with the settings gear (images/servicecard.png):
// bold shapes of one weight.
const BOLD = 2.6
// the card behind them - cuts the clock out of the calendar
const CUT = 'var(--cui-card-bg, var(--cui-body-bg))'

// Schedule: a calendar sheet - rings, a grid of days - and a clock on its corner.
export const ScheduleIcon = () => (
  <Svg>
    <g strokeWidth={BOLD}>
      <path d="M21 26H6a2.5 2.5 0 0 1-2.5-2.5v-15A2.5 2.5 0 0 1 6 6h17a2.5 2.5 0 0 1 2.5 2.5V17" />
      <path d="M3.5 11.5h22M9.5 3v5.5M19.5 3v5.5" />
    </g>
    <g fill="currentColor" stroke="none">
      {[7, 12.5, 18].flatMap((x) =>
        [15, 20].map((y) => (x === 18 && y === 20 ? null : <rect key={`${x}-${y}`} x={x} y={y} width="3.4" height="3.2" rx="0.6" />)),
      )}
    </g>
    <circle cx="24.5" cy="24.5" r="6" fill={CUT} strokeWidth={BOLD - 0.6} />
    <path d="M24.5 21.3v3.4h2.6" strokeWidth={BOLD - 0.6} />
  </Svg>
)

// Locked by a parent switched off: a padlock.
export const LockIcon = () => (
  <Svg>
    <rect x="6" y="14" width="20" height="15" rx="3" />
    <path d="M10.5 14V9.5a5.5 5.5 0 0 1 11 0V14M16 20v3" />
  </Svg>
)

// Forced idle - a parent's device stands now: an hourglass.
export const IdleIcon = () => (
  <Svg>
    <path d="M8 3h16M8 29h16" />
    <path d="M10 3v4.5a6 6 0 0 0 2.4 4.8L16 15l3.6-2.7A6 6 0 0 0 22 7.5V3" />
    <path d="M10 29v-4.5a6 6 0 0 1 2.4-4.8L16 17l3.6 2.7a6 6 0 0 1 2.4 4.8V29" />
    <path d="M13 26.5h6" />
  </Svg>
)

// Probe vs. a manual test (images/measureSensor.png): a caliper - the beam,
// the fixed and the sliding jaw - with a dial on its corner.
export const CaliperIcon = () => (
  <Svg>
    <g strokeWidth={BOLD}>
      <path d="M3 4h26v4.5H3z" />
      <path d="M5 8.5V21l3.5 3.5V8.5" />
      <path d="M12 2.5h7v8.5h-7zM13.5 11v8l3 3v-11" />
    </g>
    <circle cx="23.5" cy="23.5" r="6.5" fill={CUT} strokeWidth={BOLD - 0.6} />
    <path d="M19.8 25a3.9 3.9 0 0 1 7.4 0M23.5 25.2l2-2.4" strokeWidth={BOLD - 0.8} />
  </Svg>
)

// Maintenance: an open-end wrench - drawn upright and symmetric about its
// axis (two equal jaws, 2026-10-15), then turned 45 degrees: a round head
// with a straight slot to its center, a handle with a rounded end.
export const MaintenanceIcon = () => (
  <Svg>
    <path
      d="M13.5 27A2.5 2.5 0 0 0 18.5 27V14A6.5 6.5 0 0 0 18.5 2V8A2.5 2.5 0 0 1 13.5 8V2A6.5 6.5 0 0 0 13.5 14Z"
      transform="rotate(45 16 16)"
      strokeWidth={BOLD - 0.4}
    />
  </Svg>
)

// The light's daily energy (Settings -> Parameters -> Light; AGENTS_TO_DO.md
// 2026-10-15, after images/sun-icon.avif, redrawn as vector): a sun with
// twelve pointed rays, and in place of the original's red warning badge
// a simplified analog clock face - the day's light budget. The clock is
// in sky blue (a saturated shade for each theme) and cut out of the sun
// by a ring of the card's color. Scene units: the sun's center at 0, 0;
// draw it in an <svg> with DAILY_LIGHT_VIEW (tight bounds).
const SUN = { r: 122, rayBase: 141, rayTip: 200, rayHalf: 21, color: SUN_YELLOW }
const CLOCK = { x: 98, y: 62, r: 82, gap: 11 }
const SKY = { light: '#1683d8', dark: '#5ab8ff' }
const SKY_CSS = `.aq-sky-fill { fill: ${SKY.light}; } [data-coreui-theme='dark'] .aq-sky-fill { fill: ${SKY.dark}; }`
// the rays the clock covers (0, -30, -60 degrees) are left out
const RAY_ANGLES = [30, 60, 90, 120, 150, 180, 210, 240, 270]
const polar = (r, deg) => [r * Math.cos((deg * Math.PI) / 180), -r * Math.sin((deg * Math.PI) / 180)]
const rayPath = (deg) => {
  const half = (Math.asin(SUN.rayHalf / SUN.rayBase) * 180) / Math.PI
  const [ax, ay] = polar(SUN.rayBase, deg - half)
  const [bx, by] = polar(SUN.rayBase, deg + half)
  const [tx, ty] = polar(SUN.rayTip, deg)
  return `M${ax.toFixed(1)} ${ay.toFixed(1)} L${tx.toFixed(1)} ${ty.toFixed(1)} L${bx.toFixed(1)} ${by.toFixed(1)} Z`
}

export const DAILY_LIGHT_VIEW = { x: -205, y: -205, w: 205 + CLOCK.x + CLOCK.r + CLOCK.gap / 2 + 2, h: 410 }

export const DailyLightDrawing = () => (
  <g>
    <style>{SKY_CSS}</style>
    {RAY_ANGLES.map((deg) => (
      <path key={deg} d={rayPath(deg)} fill={SUN.color} strokeLinejoin="round" stroke={SUN.color} strokeWidth={4} />
    ))}
    <circle r={SUN.r} fill={SUN.color} />
    {/* the clock, cut out of the sun by a ring of the card's color */}
    <circle cx={CLOCK.x} cy={CLOCK.y} r={CLOCK.r + CLOCK.gap / 2} fill={CUT} />
    <g transform={`translate(${CLOCK.x} ${CLOCK.y})`}>
      <circle r={CLOCK.r - CLOCK.gap / 2} className="aq-sky-fill" />
      <g stroke="#fff" strokeLinecap="round">
        {[0, 90, 180, 270].map((deg) => {
          const [x1, y1] = polar(CLOCK.r - 22, deg)
          const [x2, y2] = polar(CLOCK.r - 38, deg)
          return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={9} />
        })}
        {/* hands: ten o'clock */}
        <line x1={0} y1={0} x2={0} y2={-48} strokeWidth={9} />
        <line x1={0} y1={0} x2={polar(32, 150)[0]} y2={polar(32, 150)[1]} strokeWidth={11} />
      </g>
      <circle r={8} fill="#fff" />
    </g>
  </g>
)

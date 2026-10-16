import React from 'react'

// The control panel's icons (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5) -
// one set: line drawings in `currentColor` on a 32x32 box, one stroke
// width, round ends, transparent background (images/icon-*.png were the
// sketches). The button around them (IconToggle) gives the hover reaction
// and the "on" look.

const STROKE = 2.2

export const Svg = ({ children }) => (
  <svg
    viewBox="0 0 32 32"
    width="100%"
    height="100%"
    fill="none"
    stroke="currentColor"
    strokeWidth={STROKE}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ display: 'block', overflow: 'visible' }}
  >
    {children}
  </svg>
)

// Main light: a lamp tube with end caps and its rays.
export const LightIcon = () => (
  <Svg>
    {/* from y 3 to 29 - the same top and bottom as the other icons */}
    <rect x="1.5" y="3" width="29" height="13" rx="6.5" />
    <path d="M7.5 3.5v12M24.5 3.5v12M11 9.5h10" />
    <path d="M10 20.5 7 29M16 20.5V29M22 20.5l3 8.5" />
  </Svg>
)

// History: a scroll with lines.
export const HistoryIcon = () => (
  <Svg>
    <path d="M8 23V6a3 3 0 0 1 3-3h15a3 3 0 0 1 3 3v2h-4" />
    <path d="M26 3a3 3 0 0 0-3 3v19a4 4 0 0 1-4 4H6a3 3 0 0 1-3-3v-3h14v2a4 4 0 0 0 2 3.5" />
    <path d="M12 9h8M12 13h8M12 17h8" />
  </Svg>
)

// Service: a gear - 8 teeth around a ring, built from its outline.
const gearPath = (() => {
  const teeth = 8
  const [rOut, rIn, cx] = [14, 10.6, 16]
  const half = Math.PI / teeth
  const points = []
  for (let i = 0; i < teeth; i++) {
    const a = i * 2 * half
    // tooth top (narrower than its base), then the gap down at the root
    points.push([rIn, a - half * 0.62], [rOut, a - half * 0.36], [rOut, a + half * 0.36], [rIn, a + half * 0.62])
  }
  const xy = ([r, a]) => `${(cx + r * Math.sin(a)).toFixed(2)} ${(cx - r * Math.cos(a)).toFixed(2)}`
  return `M${points.map(xy).join(' L')} Z`
})()

export const ServiceIcon = () => (
  <Svg>
    <path d={gearPath} />
    <circle cx="16" cy="16" r="4.5" />
  </Svg>
)

// The panel's icon button: transparent, the icon reacts on hover (color,
// a small lift); `active` - a switch that is on (the Light panel shown):
// a green outline.
export const IconToggle = ({ title, onClick, active, disabled, children }) => (
  <button
    type="button"
    className={`aq-icon-toggle${active ? ' is-active' : ''}`}
    title={title}
    aria-label={title}
    aria-pressed={active === undefined ? undefined : active}
    disabled={disabled}
    onClick={onClick}
  >
    {children}
  </button>
)

// Styles of IconToggle - rendered once by the panel.
export const ICON_TOGGLE_CSS = `
  .aq-icon-toggle {
    width: var(--aq-icon-size);
    height: var(--aq-icon-size);
    padding: 0;
    border: none;
    background: transparent;
    color: var(--cui-body-color);
    cursor: pointer;
    flex: none;
    transition: color 0.15s, transform 0.15s, filter 0.15s;
  }
  .aq-icon-toggle:hover:not(:disabled),
  .aq-icon-toggle:focus-visible {
    color: var(--cui-primary);
    transform: translateY(-1px) scale(1.06);
    outline: none;
  }
  .aq-icon-toggle.is-active,
  .aq-icon-toggle.is-active:hover { color: var(--cui-success); }
  .aq-icon-toggle:disabled { color: var(--cui-secondary-color); opacity: 0.45; cursor: default; }
`

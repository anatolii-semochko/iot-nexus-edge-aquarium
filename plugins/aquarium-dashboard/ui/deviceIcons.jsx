import React from 'react'
import { LightIcon, Svg } from './controlIcons'

// Device icons (AGENTS_TO_DO.md 2026-10-11) - the dashboard's Service ->
// Devices cards. The same line style as the control panel's icons
// (controlIcons.jsx: 32x32, one stroke, `currentColor`, transparent),
// each drawn after its device on the aquarium scene (panelEquipment.jsx)
// so the two read as one set. Probes carry their quantity as a label.

// Mirrored left-right (the shapes only - a label is placed, not flipped).
const Mirror = ({ children }) => <g transform="translate(32 0) scale(-1 1)">{children}</g>

const Label = ({ children, x = 22, y = 20, size = 9 }) => (
  <text x={x} y={y} fill="currentColor" stroke="none" fontSize={size} fontWeight={700} textAnchor="middle" fontFamily="inherit">
    {children}
  </text>
)

// Water / room thermometer.
const Thermometer = () => (
  <Svg>
    <path d="M13 19V6a3 3 0 0 1 6 0v13" />
    <circle cx="16" cy="23.5" r="5" />
    <path d="M16 23.5V11M22 8h3M22 12h3M22 16h3" />
  </Svg>
)
const RoomThermometer = () => (
  <Svg>
    <path d="M3 15 16 4l13 11M7 12v16h18V12" />
    <path d="M15 22v-8a1.5 1.5 0 0 1 3 0v8" />
    <circle cx="16.5" cy="24" r="2.5" />
  </Svg>
)
// Spiral heater as on the scene: cable, cap with its LED, two rods and a
// helix - front halves of the turns solid, back halves faint, each back
// half leading down to the next turn.
const HELIX_TURNS = [19, 25.5]
const Heater = () => (
  <Svg>
    <path d="M16 1v3" />
    <rect x="11" y="4" width="10" height="9" rx="2" />
    <circle cx="16" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
    <path d="M13.5 13v6M18.5 13v5" />
    {HELIX_TURNS.map((y, i) => (
      <React.Fragment key={y}>
        <path d={`M6 ${y}A10 2.6 0 0 0 26 ${y + 1.5}`} />
        {i < HELIX_TURNS.length - 1 && <path d={`M26 ${y + 1.5}C26 ${y - 2.5} 6 ${y + 2.5} 6 ${y + 6.5}`} opacity={0.45} />}
      </React.Fragment>
    ))}
  </Svg>
)
// Circulation pump: motor, nozzle, base.
const Pump = () => (
  <Svg>
    <rect x="10" y="9" width="18" height="14" rx="3" />
    <path d="M10 13H4v6h6M15 9v14M20 9v14M8 28h22M13 23v5M25 23v5" />
  </Svg>
)
// Flow meter: an in-line wheel and the flow's direction.
const FlowMeter = () => (
  <Svg>
    <circle cx="16" cy="16" r="9" />
    <path d="M2 16h5M25 16h5M11 16h10M18 12.5l3.5 3.5-3.5 3.5" />
  </Svg>
)
// Air pump (compressor): body, handle, fins, outlet - outlet on the left.
const AirPump = () => (
  <Svg>
    <Mirror>
      <rect x="4" y="12" width="21" height="14" rx="4" />
      <path d="M10 12V8h10v4M10 16v6M14.5 16v6M19 16v6M25 19h3V8" />
    </Mirror>
  </Svg>
)
// UV sterilizer: an upright lamp in its sleeve, light around it.
const Uv = () => (
  <Svg>
    <path d="M12 2h8v6h-8z" />
    <rect x="12" y="8" width="8" height="21" rx="4" />
    <path d="M16 12v13M4 13l4 1.5M4 21h4M28 13l-4 1.5M28 21h-4" />
  </Svg>
)
// Water level switches: a tank, its water line, a float on the line.
const Level = () => (
  <Svg>
    <path d="M3 6v20a3 3 0 0 0 3 3h20a3 3 0 0 0 3-3V6" />
    <path d="M3 15q3.25-2.5 6.5 0t6.5 0 6.5 0 6.5 0" />
    <path d="M20 3v8" />
    <circle cx="20" cy="15" r="3.5" />
  </Svg>
)
// Fresh-water refill: a tap with its handle and a drop - spout on the left.
const Tap = () => (
  <Svg>
    <Mirror>
      <path d="M2 10h17a5 5 0 0 1 5 5v4" />
      <path d="M2 16h15a2 2 0 0 1 2 2v1" />
      <path d="M12 10V5M8 5h8" />
      <path d="M21.5 24.5q0 2.5 2 2.5t2-2.5q0-2-2-4.5-2 2.5-2 4.5" />
    </Mirror>
  </Svg>
)
// Pressure gauge.
const Gauge = () => (
  <Svg>
    <circle cx="16" cy="16" r="12" />
    <path d="M16 16l5.5-6M9 20h2M21 20h2M16 7v2M10 11l1.5 1.5" />
    <circle cx="16" cy="16" r="1.5" />
  </Svg>
)
// Extra filter (e.g. a sand filter): a housing under its head, filled.
const Filter = () => (
  <Svg>
    <path d="M7 4h18v5H7zM9 9v17a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V9" />
    <path d="M9 17h14" />
    <g fill="currentColor" stroke="none">
      <circle cx="13" cy="21" r="1" />
      <circle cx="18" cy="20" r="1" />
      <circle cx="15.5" cy="24.5" r="1" />
      <circle cx="20" cy="24" r="1" />
      <circle cx="12.5" cy="26" r="1" />
    </g>
  </Svg>
)
// A measuring probe (electrode) labeled with its quantity.
const probe = (label, size) => {
  const Probe = () => (
    <Svg>
      <path d="M6 3h6v13l-1 2v8a2 2 0 0 1-4 0v-8l-1-2z" />
      <Label x={22} y={19} size={size}>
        {label}
      </Label>
    </Svg>
  )
  return Probe
}
// CO2 cylinder, lying, its valve on the left.
const Cylinder = () => (
  <Svg>
    <Mirror>
      <rect x="2" y="10" width="24" height="13" rx="6.5" />
      <path d="M26 14h3v5h-3" />
    </Mirror>
    <Label x={18.5} y={19.5} size={7}>
      CO2
    </Label>
  </Svg>
)
// Bubble counter: rising bubbles.
const Bubbles = () => (
  <Svg>
    <circle cx="11" cy="24" r="4" />
    <circle cx="19" cy="16" r="3" />
    <circle cx="13" cy="9" r="2.2" />
    <circle cx="20.5" cy="4.5" r="1.5" />
  </Svg>
)
// CO2 solenoid valve: the valve body and its coil.
const Valve = () => (
  <Svg>
    <path d="M3 13l12 7-12 7zM29 13l-12 7 12 7z" />
    <path d="M16 20v-8" />
    <rect x="11" y="3" width="10" height="9" rx="2" />
  </Svg>
)
// Peristaltic dosing pump: round head with a three-roller rotor.
const DosingPump = () => (
  <Svg>
    <rect x="4" y="3" width="24" height="22" rx="4" />
    <circle cx="16" cy="14" r="7.5" />
    <circle cx="16" cy="10" r="2" />
    <circle cx="19.5" cy="16" r="2" />
    <circle cx="12.5" cy="16" r="2" />
    <path d="M12 25v5M20 25v5" />
  </Svg>
)
// Fertilizer bottle with its level.
const Bottle = () => (
  <Svg>
    <path d="M13 2h6v5l4 4v16a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3V11l4-4z" />
    <path d="M9 19h14" />
  </Svg>
)

export const DEVICE_ICONS = {
  thermometer: Thermometer,
  roomThermometer: RoomThermometer,
  heater: Heater,
  pump: Pump,
  flowMeter: FlowMeter,
  airPump: AirPump,
  uv: Uv,
  level: Level,
  tap: Tap,
  gauge: Gauge,
  filter: Filter,
  ph: probe('pH', 10),
  o2: probe('O2', 10),
  ec: probe('EC', 10),
  no3: probe('NO3', 7.5),
  nh4: probe('NH4', 7.5),
  cylinder: Cylinder,
  bubbles: Bubbles,
  valve: Valve,
  dosingPump: DosingPump,
  bottle: Bottle,
  light: LightIcon,
}

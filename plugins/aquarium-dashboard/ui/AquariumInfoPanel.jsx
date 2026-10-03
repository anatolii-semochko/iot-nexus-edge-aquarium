import React, { useId } from 'react'
import SimpleRoundGauge from './SimpleRoundGauge'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'
import { BioFilter, DosingPump, FertilizerBottle, SpiralHeater, UvSterilizer, WaterFilter, WaterPump } from './panelEquipment'
import {
  AIR_COMPRESSOR_OUTLET,
  AirPump,
  Bubbles,
  Co2Cylinder,
  Lamp,
  TAP_INLET,
  Tap,
  Weather,
} from './panelIcons'
import { O2_LINE_COLOR, STATE_COLORS, ZONE_COLORS, line, solidColor } from './panelTheme'

// Aquarium info panel (AGENTS_TO_DO.md 2026-09-29) - one scalable SVG
// scene: the tank with its water, and every device/sensor drawn in place.
// Scene units: 1600 x 1000. `elements` - array from demoElements.js (or,
// later, the same shape built from real devices/processes).

const W = 1600
const H = 1000
const SURFACE = 215
const TANK = { left: 40, right: 1560, bottom: 950 }

// Gentle wave along the water surface.
const surfacePath = (() => {
  let d = `M${TANK.left} ${SURFACE} q20 -6 40 0`
  for (let px = TANK.left + 40; px < TANK.right; px += 40) d += ' t40 0'
  return d
})()

// [id, x, y, r] - all SimpleRoundGauge (2026-10-01); the detailed
// PrecisionRoundGauge stays in the core's visual elements library for
// later (core AGENTS.md section 86).
const GAUGES = [
  ['temp', 190, 380, 92],
  ['salt', 450, 380, 92],
  ['o2', 720, 380, 92],
  ['ph', 1010, 380, 92],
  ['flow', 315, 665, 64],
  ['clogging', 495, 665, 64],
  ['co2Days', 1020, 665, 64],
  ['filterDays', 1330, 330, 60],
]

// Compressor position; the air line's horizontal run goes from its brass
// outlet to the bubble column at x 590 (32 units since 2026-10-01).
const AIR_PUMP_X = 606
const TAP_X = 1250
const TAP_Y = 45

const CHANNELS = ['1', '2', '3', '4', '5']

const AquariumInfoPanel = ({ elements }) => {
  const gradId = useId()
  const el = Object.fromEntries(elements.map((e) => [e.id, e]))
  const st = (id) => el[id]?.state ?? 'absent'
  // Pump housing follows the flow gauge's current zone (green / yellow /
  // red); the reference image's red when there is no flow reading.
  const flow = el.flow
  const pumpHousing =
    flow && flow.state !== 'absent' && flow.value != null ? ZONE_COLORS[zoneAt(flow.value, flow.limits)] : '#d7263d'

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', fontFamily: 'inherit' }}>
      <style>{`
        .aq-flip { transform-box: fill-box; transform-origin: center; animation: aq-flip 0.8s steps(1, end) infinite; }
        .aq-flip-axis { animation: aq-flip 0.8s steps(1, end) infinite; }
        .aq-rain-a { animation: aq-rain-a 1s steps(1, end) infinite; }
        .aq-rain-b { animation: aq-rain-b 1s steps(1, end) infinite; }
        @keyframes aq-rain-a { 0% { transform: translateY(0); } 50% { transform: translateY(23px); } 100% { transform: translateY(0); } }
        @keyframes aq-rain-b { 0% { transform: translateY(0); } 50% { transform: translateY(-23px); } 100% { transform: translateY(0); } }
        .aq-spin { animation: aq-spin 1.6s linear infinite; }
        @keyframes aq-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .aq-flicker { animation: aq-flicker 0.25s steps(1, end) infinite; }
        @keyframes aq-flicker { 0% { opacity: 1; } 50% { opacity: 0.3; } 100% { opacity: 1; } }
        @keyframes aq-flip { 0% { transform: scaleX(1); } 50% { transform: scaleX(-1); } 100% { transform: scaleX(1); } }
      `}</style>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e6f3fc" />
          <stop offset="1" stopColor="#b7daf1" />
        </linearGradient>
      </defs>

      {/* Water + glass */}
      <rect x={TANK.left} y={SURFACE} width={TANK.right - TANK.left} height={TANK.bottom - SURFACE} fill={`url(#${gradId})`} />
      <path d={surfacePath} fill="none" stroke="#8ec5ea" strokeWidth={2} />
      <path
        d={`M${TANK.left} 30 V${TANK.bottom} H${TANK.right} V30`}
        fill="none"
        stroke="#4a90d9"
        strokeWidth={16}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Above the water */}
      {/* Cloud centered on the lamp's level (y ~112); the bolt's tip (local
          y 170) dips ~10 below the surface. */}
      <Weather x={95} y={55} state={st('weather')} thunder={el.weather?.thunder} />
      <Lamp x={560} y={70} state={st('lamp')} powerW={el.lamp?.value} maxW={el.lamp?.limits?.max} />
      <Tap x={TAP_X} y={TAP_Y} state={st('tap')} />
      {/* Refill line: filter -> tap, as thick as the tap's own inlet and
          painted like the tap (solid, scales with the scene), rounded bends. */}
      <path
        d={`M${TAP_X + TAP_INLET.x} ${TAP_Y + TAP_INLET.y} H1460 A30 30 0 0 1 1490 ${TAP_Y + TAP_INLET.y + 30} V405 A30 30 0 0 1 1460 435 H1418`}
        fill="none"
        stroke={STATE_COLORS[st('tap')]}
        strokeWidth={TAP_INLET.height}
      />

      {/* Gas lines and bubbles (under the gauges) */}
      <path d={`M${AIR_PUMP_X + AIR_COMPRESSOR_OUTLET.x} 850 H590 V762`} {...line(solidColor(st('airPump'), O2_LINE_COLOR))} />
      <path d="M892 855 H865 V762" {...line(solidColor(st('co2')))} />
      <Bubbles cx={590} bottom={750} top={SURFACE + 20} state={st('airPump')} />
      <Bubbles cx={865} bottom={750} top={SURFACE + 20} state={st('co2')} variant={1} />

      {GAUGES.map(([id, x, y, r]) =>
        el[id] ? (
          <SimpleRoundGauge
            key={id}
            x={x}
            y={y}
            r={r}
            value={el[id].value}
            limits={el[id].limits}
            label={el[id].label}
            unit={el[id].unit}
            decimals={el[id].decimals}
            state={el[id].state}
          />
        ) : null,
      )}

      {/* Equipment */}
      <WaterFilter x={1250} y={415} state={st('filter')} />
      <SpiralHeater x={105} y={780} state={st('heater')} />
      <WaterPump x={210} y={812} state={st('pump')} housingColor={pumpHousing} />
      <BioFilter x={438} y={806} state={st('strainer')} />
      {/* Temporary spot between the compressor and the O2 gauge, until the
          final layout. */}
      <UvSterilizer x={700} y={515} state={st('uv')} />
      <AirPump x={AIR_PUMP_X} y={850 - AIR_COMPRESSOR_OUTLET.y} state={st('airPump')} />
      <Co2Cylinder x={890} y={805} state={st('co2')} />

      {/* Fertilizer channels: dosing pump above its bottle, 70 apart. */}
      {CHANNELS.map((n, i) => {
        const cx = 1194 + i * 70 // bottle 66 wide, the 60-wide pump centered over it
        const pump = el[`pump${n}`]
        const bottle = el[`bottle${n}`]
        return (
          <g key={n}>
            {pump && (
              <g>
                <title>{pump.name}</title>
                <DosingPump x={cx + 3} y={698} state={pump.state} />
              </g>
            )}
            {bottle && (
              <g>
                <title>{bottle.name}</title>
                <FertilizerBottle
                  x={cx}
                  y={778}
                  state={bottle.state}
                  level={bottle.value}
                  limits={bottle.limits}
                  capColor={bottle.capColor}
                  fertilizer={bottle.fertilizer}
                  volumeL={bottle.volumeL}
                  daysLeft={bottle.daysLeft}
                />
              </g>
            )}
          </g>
        )
      })}
    </svg>
  )
}

export default AquariumInfoPanel

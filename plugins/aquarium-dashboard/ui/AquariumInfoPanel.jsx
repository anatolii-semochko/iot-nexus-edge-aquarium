import React, { useEffect, useId, useState } from 'react'
import SimpleRoundGauge from './SimpleRoundGauge'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'
import { usePersistedState } from 'src/hooks/usePersistedState'
import { gaugeModes, nextPeriod, withDeviceValues } from './gaugeModel'
import {
  BioFilter,
  Diffuser,
  DosingPump,
  FertilizerBottle,
  FILTER_INLET,
  INTERNAL_FILTER_SIZE,
  InternalFilter,
  SpiralHeater,   UV_GLASS_TOP,
  UV_WIDTH,
  UvSterilizer,
  WATER_FILTER_BOX,
  WaterFilter,
  WaterPump,
} from './panelEquipment'
import {
  AIR_COMPRESSOR_OUTLET,
  AirPump,
  Bubbles,
  Co2Cylinder,
  Lamp,
  TAP_INLET,
  TAP_STREAM_AXIS,
  Tap,
  Weather,
} from './panelIcons'
import { O2_LINE_COLOR, STATE_COLORS, ZONE_COLORS, line, solidColor } from './panelTheme'

// Aquarium info panel (AGENTS_TO_DO.md 2026-09-29) - one scalable SVG
// scene: the tank with its water, and every device/sensor drawn in place.
// Scene units: 1600 x ~960. `elements` - array from demoElements.js (or,
// later, the same shape built from real devices/processes).

const SURFACE = 215
const TANK = { left: 40, right: 1560, bottom: 950 }
const GLASS_STROKE = 23
// The scene ends at the bottom glass's outer edge - the photo and
// maintenance block attaches right under it (AQUARIUM V4.png, 2026-10-10).
const H = TANK.bottom + GLASS_STROKE / 2
// Top of the side panes: a straight cut with small ground edges
// (AQUARIUM V3.png, 2026-10-10), not a round cap.
const GLASS_TOP = 18.5
const GLASS_EDGE_R = 3
// Shown horizontally: exactly the tank incl. its glass (2026-10-06) - the
// card's own padding is the only side margin, the same as the tabs'
// under the panel.
const VIEW_LEFT = TANK.left - GLASS_STROKE / 2
const VIEW_WIDTH = TANK.right - TANK.left + GLASS_STROKE
// the scene's width to its height
export const SCENE_RATIO = VIEW_WIDTH / H

// Gentle wave along the water surface at height `y`.
const wavePath = (y) => {
  let d = `M${TANK.left} ${y} q20 -6 40 0`
  for (let px = TANK.left + 40; px < TANK.right; px += 40) d += ' t40 0'
  return d
}
const surfacePath = wavePath(SURFACE)

// Water level (AGENTS_TO_DO.md 2026-10-09, answer 8): overflow (drain
// blocked) - the water rises and floods the elements above the normal
// line, drawn as a layer over them; low (leak) - the surface drops to half
// the depth. Both red instead of blue.
const OVERFLOW_SURFACE = 95
const LOW_SURFACE = SURFACE + (TANK.bottom - SURFACE) / 2
const WATER_COLORS = { normal: ['#e6f3fc', '#b7daf1', '#8ec5ea'], alarm: ['#fde4e4', '#f3b0b0', '#e55353'] }

// Layout after the user's REFACTORING.png (2026-10-04) and AQUARIUM V3.png
// (2026-10-10), measured and converted to scene units (V3: scene = mockup
// * 0.966, measured on the tank walls). Gauges come in two sizes: medium
// r 92 and small r 63.
// V3: the water-quality gauges sit on two rows with one pitch - NO3, NH4,
// EC in line with Temp (Temp-NO3 = NO3-NH4), O2 and pH below between them
// - symmetric about the center line between the two diffusers. The CO2
// group (diffuser, cylinder, gauge, lines) moved right by CO2_SHIFT.
const CO2_SHIFT = 20.5
const O2_DIFFUSER_X = 546.9 // diffuser centers
const CO2_DIFFUSER_X = 709.4 + CO2_SHIFT
const CENTER_X = (O2_DIFFUSER_X + CO2_DIFFUSER_X) / 2
const TEMP_X = 205
const PITCH = (CENTER_X - TEMP_X) / 2
const ROW_1 = 366
const ROW_2 = 581
const CO2_GAUGE_X = 857 + CO2_SHIFT
// AQUARIUM V15.png (2026-10-19): a little up and left, under the larger filter
const SUPPLY_GAUGE = { x: 1053, y: 477.5 }
// [id, x, y, r] - all SimpleRoundGauge.
const GAUGES = [
  ['temp', TEMP_X, ROW_1, 92],
  ['no3', CENTER_X - PITCH, ROW_1, 92],
  ['nh4', CENTER_X, ROW_1, 92],
  ['ec', CENTER_X + PITCH, ROW_1, 92],
  ['o2', CENTER_X - PITCH / 2, ROW_2, 92],
  ['ph', CENTER_X + PITCH / 2, ROW_2, 92],
  ['supply', SUPPLY_GAUGE.x, SUPPLY_GAUGE.y, 63],
  ['flow', TEMP_X, 740, 63],
  ['clogging', 400, 740, 63],
  ['co2Days', CO2_GAUGE_X, 740, 63],
]
const gaugeBottom = (id) => {
  const g = GAUGES.find((e) => e[0] === id)
  return g[2] + g[3] * 1.05 // rim outer edge
}
const gaugeTop = (id) => {
  const g = GAUGES.find((e) => e[0] === id)
  return g[2] - g[3] * 1.05
}

// The tap is placed so its stream falls on this axis.
const GROUP_AXIS = 1308
const TAP_X = GROUP_AXIS - TAP_STREAM_AXIS
const TAP_Y = 46

// The fresh-water filter (AQUARIUM V15.png, 2026-10-19): its bottom-left
// corner stays where V3 put it; it grows, keeping its proportions, until
// its top is level with the large gauges' top.
const FILTER_CORNER = { left: 1138.7, bottom: 554.5 }
const FILTER_ASPECT = 1.33 / 1.355 // drawing scales x / y
const FILTER_SY = (FILTER_CORNER.bottom - gaugeTop('temp')) / (WATER_FILTER_BOX.bottom - WATER_FILTER_BOX.top)
const FILTER_SX = FILTER_SY * FILTER_ASPECT
// The refill line's bend down to the filter and its straight run into the
// filter's inlet.
const REFILL_BEND = 30
const REFILL_RUN = 12

const LAYOUT = {
  lamp: { x: 492.7, y: 54.9 },
  filter: {
    x: FILTER_CORNER.left - WATER_FILTER_BOX.left * FILTER_SX,
    y: gaugeTop('temp') - WATER_FILTER_BOX.top * FILTER_SY,
    sx: FILTER_SX,
    sy: FILTER_SY,
  },
  heater: { x: 205 - 36, y: 469 },
  pump: { x: 109, y: 819.3, s: 0.86 },
  // bio-filter incl. its hose adapter ~95 high (REFACTORING-3.png), bottom
  // on the pump's bottom
  // centered under the Clogging gauge (x 400): 400 - 60 * sx
  bioFilter: { x: 400 - 60 * 0.767, y: 825.0, sx: 0.767, sy: 0.733 },
  o2Diffuser: { x: O2_DIFFUSER_X - 14.5, y: 743 },
  co2Diffuser: { x: CO2_DIFFUSER_X - 14.5, y: 743 },
  compressor: { x: 552.2, y: 824.6, sx: 0.575, sy: 0.907 },
  co2: { x: 756.2 + CO2_SHIFT, y: 845.4, w: 189, h: 69 },
  // UV: centered on x 1031 (V3), top on the dosing pumps' top, the glass
  // ending on the bottles' bottom line (pump top 617.7 .. bottle bottom
  // ~909.5 incl. its outline, measured on a render; uv-lamp-2.png).
  uv: { x: 1031 - UV_WIDTH / 2, y: 617.7, glassLen: 909.5 - 617.7 - UV_GLASS_TOP },
  // internal filters (AQUARIUM V9.png): a block between the heater and the
  // O2 gauge - one centered, two side by side at their natural size, more
  // narrowed to the block's width
  internalFilters: { cx: 341, y: 516, pitch: 60, width: 160 },
  channels: { firstCenter: 1138.8, step: 84.6, pumpY: 617.7, pumpS: 1.18, bottleY: 714.8, bottleSx: 1.09, bottleSy: 1.21 },
}
// Where the refill line enters the filter head.
const FILTER_INLET_X = LAYOUT.filter.x + FILTER_INLET.x * LAYOUT.filter.sx
const FILTER_INLET_Y = LAYOUT.filter.y + FILTER_INLET.y * LAYOUT.filter.sy
// the refill line's vertical run, right of the filter
const REFILL_PIPE_X = FILTER_INLET_X + REFILL_RUN + REFILL_BEND
// Gas lines: from each diffuser's nozzle down and across to the compressor
// outlet / the cylinder valve.
const O2_X = LAYOUT.o2Diffuser.x + 14.5
const CO2_X = LAYOUT.co2Diffuser.x + 14.5
const DIFF_JOINT_Y = LAYOUT.o2Diffuser.y + 45
const O2_OUTLET_Y = LAYOUT.compressor.y + AIR_COMPRESSOR_OUTLET.y * LAYOUT.compressor.sy
const CO2_VALVE_Y = LAYOUT.co2.y + LAYOUT.co2.h * 0.48
// Gauge -> device connectors: one style everywhere.
const CONNECTOR = { stroke: '#3c4047', strokeWidth: 4 }

const CHANNELS = ['1', '2', '3', '4', '5']
const INTERNAL_FILTERS = ['1', '2', '3', '4']
const CARTRIDGES = ['1', '2', '3']

// One gauge with its own view (mode + graph period), kept in the cookie
// `<aquarium id>.dashboard.<gauge id>` (AGENTS_TO_DO.md 2026-10-06);
// analog by default. A saved mode the gauge no longer offers falls back
// to analog.
const PanelGauge = ({ element, x, y, r, now, onConfigure, storageKey }) => {
  const modes = gaugeModes(element)
  const [view, setView] = usePersistedState(`${storageKey}.dashboard.${element.id}`, {
    mode: 'analog',
    period: element.graphPeriod ?? '2d',
  })
  // the demo scenario drives the view through `element.view` without
  // touching the saved one
  const shown = element.view ?? view
  const mode = modes.includes(shown.mode) ? shown.mode : 'analog'
  return (
    <SimpleRoundGauge
      x={x}
      y={y}
      r={r}
      element={element}
      mode={mode}
      period={shown.period}
      modeCount={modes.length}
      now={now}
      onCycleMode={() => setView({ mode: modes[(modes.indexOf(mode) + 1) % modes.length] })}
      onCyclePeriod={() => setView({ period: nextPeriod(view.period) })}
      onConfigure={onConfigure ? () => onConfigure(element.id) : undefined}
    />
  )
}

// Current time for the graph axes, refreshed once a minute.
const useMinuteClock = () => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60 * 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

// `onConfigureGauge(id)` - the gauge gear was clicked. `storageKey` -
// namespace of the per-gauge views in the cookie (one per aquarium).
const AquariumInfoPanel = ({ elements, onConfigureGauge, storageKey }) => {
  const gradId = useId()
  const floodId = useId()
  const now = useMinuteClock()
  const el = Object.fromEntries(elements.map((e) => [e.id, e]))
  const st = (id) => el[id]?.state ?? 'absent'
  // Pump housing follows the flow gauge's current zone (green / yellow /
  // red); the reference image's red when there is no flow reading.
  const flow = el.flow
  const pumpHousing =
    flow && flow.state !== 'absent' && flow.value != null ? ZONE_COLORS[zoneAt(flow.value, flow.limits)] : '#d7263d'
  const level = el.water?.state === 'active' ? el.water.level : 'normal'
  const [waterTop, waterMid, waterLine] = WATER_COLORS[level === 'normal' ? 'normal' : 'alarm']
  const waterSurface = level === 'low' ? wavePath(LOW_SURFACE) : surfacePath

  return (
    <svg viewBox={`${VIEW_LEFT} 0 ${VIEW_WIDTH} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', fontFamily: 'inherit' }}>
      <style>{`
        .aq-flip { transform-box: fill-box; transform-origin: center; animation: aq-flip 0.4s steps(1, end) infinite; }
        .aq-flip-axis { animation: aq-flip 0.4s steps(1, end) infinite; }
        .aq-rain-a { animation: aq-rain-a 1s steps(1, end) infinite; }
        .aq-rain-b { animation: aq-rain-b 1s steps(1, end) infinite; }
        @keyframes aq-rain-a { 0% { transform: translateY(0); } 50% { transform: translateY(23px); } 100% { transform: translateY(0); } }
        @keyframes aq-rain-b { 0% { transform: translateY(0); } 50% { transform: translateY(-23px); } 100% { transform: translateY(0); } }
        .aq-spin { animation: aq-spin 1.6s linear infinite; }
        /* the internal filters' pumps run faster than the dosing pumps (2026-10-15) */
        .aq-spin-fast { animation: aq-spin 0.3s linear infinite; }
        @keyframes aq-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .aq-flicker { animation: aq-flicker 0.25s steps(1, end) infinite; }
        @keyframes aq-flicker { 0% { opacity: 1; } 50% { opacity: 0.3; } 100% { opacity: 1; } }
        @keyframes aq-flip { 0% { transform: scaleX(1); } 50% { transform: scaleX(-1); } 100% { transform: scaleX(1); } }
      `}</style>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={waterTop} />
          <stop offset="1" stopColor={waterMid} />
        </linearGradient>
      </defs>

      {/* Water + glass - the water's top edge is the wave itself, so no flat
          seam shows between the crests */}
      <path d={`${waterSurface} V${TANK.bottom} H${TANK.left} Z`} fill={`url(#${gradId})`} />
      <path d={waterSurface} fill="none" stroke={waterLine} strokeWidth={2} />
      <path
        d={`M${TANK.left} ${GLASS_TOP + GLASS_EDGE_R} V${TANK.bottom} H${TANK.right} V${GLASS_TOP + GLASS_EDGE_R}`}
        fill="none"
        stroke="#4a90d9"
        strokeWidth={GLASS_STROKE}
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      {[TANK.left, TANK.right].map((x) => (
        <rect key={x} x={x - GLASS_STROKE / 2} y={GLASS_TOP} width={GLASS_STROKE} height={4 * GLASS_EDGE_R} rx={GLASS_EDGE_R} fill="#4a90d9" />
      ))}

      {/* Above the water */}
      {/* Cloud centered on the lamp's level (y ~112); the bolt's tip (local
          y 170) dips ~10 below the surface. */}
      <Weather x={95} y={55} state={st('weather')} thunder={el.weather?.thunder} />
      <Lamp
        x={LAYOUT.lamp.x}
        y={LAYOUT.lamp.y}
        state={st('lamp')}
        powerW={el.lamp?.value}
        maxW={el.lamp?.limits?.max}
        whDay={el.lamp?.whDay}
      />
      <Tap x={TAP_X} y={TAP_Y} state={st('tap')} />
      {/* Refill line: tap -> water filter head, as thick as the tap's inlet
          and in the tap's color, rounded bends. */}
      <path
        // starts 1.5 inside the tap's cut inlet tail: an exact butt joint
        // showed a hairline anti-aliasing seam
        d={`M${TAP_X + TAP_INLET.x - 1.5} ${TAP_Y + TAP_INLET.y} H${REFILL_PIPE_X - REFILL_BEND} A${REFILL_BEND} ${REFILL_BEND} 0 0 1 ${REFILL_PIPE_X} ${TAP_Y + TAP_INLET.y + REFILL_BEND} V${FILTER_INLET_Y - REFILL_BEND} A${REFILL_BEND} ${REFILL_BEND} 0 0 1 ${REFILL_PIPE_X - REFILL_BEND} ${FILTER_INLET_Y} H${FILTER_INLET_X}`}
        fill="none"
        stroke={STATE_COLORS[st('tap')]}
        strokeWidth={TAP_INLET.height}
      />

      {/* Gas lines, diffusers and bubbles (under the gauges) */}
      <path
        d={`M${O2_X} ${DIFF_JOINT_Y} V${O2_OUTLET_Y} H${LAYOUT.compressor.x + AIR_COMPRESSOR_OUTLET.x * LAYOUT.compressor.sx}`}
        {...line(solidColor(st('airPump'), O2_LINE_COLOR))}
      />
      <path d={`M${CO2_X} ${DIFF_JOINT_Y} V${CO2_VALVE_Y} H${LAYOUT.co2.x + 2}`} {...line(solidColor(st('co2')))} />
      {/* diffusers under the bubbles - the lowest bubble, centered on the
          diffuser's top edge, shows its upper half over the diffuser */}
      <Diffuser x={LAYOUT.o2Diffuser.x} y={LAYOUT.o2Diffuser.y} state={st('airPump')} color="#3b82e6" />
      <Diffuser x={LAYOUT.co2Diffuser.x} y={LAYOUT.co2Diffuser.y} state={st('co2')} color="#9a9a9a" />
      <Bubbles cx={O2_X} bottom={LAYOUT.o2Diffuser.y} top={SURFACE + 20} state={st('airPump')} />
      <Bubbles cx={CO2_X} bottom={LAYOUT.co2Diffuser.y} top={SURFACE + 20} state={st('co2')} variant={1} />

      {/* Gauge -> device connectors: light grey only when the devices at
          BOTH ends are unavailable - one available end keeps it drawn */}
      {[
        ['temp', 'heater', `M205 ${gaugeBottom('temp')} V${LAYOUT.heater.y}`],
        ['flow', 'pump', `M205 ${gaugeBottom('flow')} V${LAYOUT.pump.y + 30 * LAYOUT.pump.s}`],
        ['clogging', 'strainer', `M390 ${gaugeBottom('clogging') - 2} V${LAYOUT.bioFilter.y - 1.5 * LAYOUT.bioFilter.sy}`],
        ['clogging', 'strainer', `M410 ${gaugeBottom('clogging') - 2} V${LAYOUT.bioFilter.y - 1.5 * LAYOUT.bioFilter.sy}`],
        ['co2Days', 'co2', `M${CO2_GAUGE_X} ${gaugeBottom('co2Days')} V${LAYOUT.co2.y}`],
        // supply pressure gauge -> the filter head's inlet side
        ['supply', 'filter', `M${SUPPLY_GAUGE.x} ${gaugeTop('supply')} V${FILTER_INLET_Y} H${LAYOUT.filter.x}`],
      ].map(([gauge, device, d]) => (
        <path
          key={d}
          d={d}
          fill="none"
          {...CONNECTOR}
          stroke={st(gauge) === 'absent' && st(device) === 'absent' ? STATE_COLORS.absent : CONNECTOR.stroke}
        />
      ))}

      {GAUGES.map(([id, x, y, r]) =>
        el[id] ? (
          <PanelGauge key={id} element={withDeviceValues(el[id], el)} x={x} y={y} r={r} now={now} onConfigure={onConfigureGauge} storageKey={storageKey} />
        ) : null,
      )}

      {/* Equipment */}
      <WaterFilter
        x={LAYOUT.filter.x}
        y={LAYOUT.filter.y}
        sx={LAYOUT.filter.sx}
        sy={LAYOUT.filter.sy}
        state={st('filter')}
        cartridges={CARTRIDGES.map((n) => el[`cartridge${n}`])}
      />
      <SpiralHeater x={LAYOUT.heater.x} y={LAYOUT.heater.y} state={st('heater')} />
      <g transform={`translate(${LAYOUT.pump.x} ${LAYOUT.pump.y}) scale(${LAYOUT.pump.s})`}>
        <WaterPump x={0} y={0} state={st('pump')} housingColor={pumpHousing} />
      </g>
      <g transform={`translate(${LAYOUT.bioFilter.x} ${LAYOUT.bioFilter.y}) scale(${LAYOUT.bioFilter.sx} ${LAYOUT.bioFilter.sy})`}>
        <BioFilter x={0} y={0} state={st('strainer')} />
      </g>
      <UvSterilizer x={LAYOUT.uv.x} y={LAYOUT.uv.y} state={st('uv')} glassLen={LAYOUT.uv.glassLen} />
      <g transform={`translate(${LAYOUT.compressor.x} ${LAYOUT.compressor.y}) scale(${LAYOUT.compressor.sx} ${LAYOUT.compressor.sy})`}>
        <AirPump x={0} y={0} state={st('airPump')} />
      </g>
      <Co2Cylinder x={LAYOUT.co2.x} y={LAYOUT.co2.y} w={LAYOUT.co2.w} h={LAYOUT.co2.h} state={st('co2')} />

      {/* Internal filters: only the installed ones - not even a placeholder
          without them (AGENTS_TO_DO.md 2026-10-15) */}
      {(() => {
        const shown = INTERNAL_FILTERS.map((n) => el[`internalFilter${n}`]).filter((f) => f && f.state !== 'absent')
        const { cx, y, pitch, width } = LAYOUT.internalFilters
        const step = Math.min(pitch, width / shown.length)
        const s = step / pitch
        return shown.map((f, i) => (
          <g key={f.id} transform={`translate(${cx + (i - (shown.length - 1) / 2) * step - (INTERNAL_FILTER_SIZE.w * s) / 2} ${y}) scale(${s})`}>
            <title>{f.name}</title>
            <InternalFilter x={0} y={0} state={f.state} />
          </g>
        ))
      })()}

      {/* Fertilizer channels: dosing pump above its bottle, centered on the
          group axis. */}
      {CHANNELS.map((n, i) => {
        const { firstCenter, step, pumpY, pumpS, bottleY, bottleSx, bottleSy } = LAYOUT.channels
        const cx = firstCenter + i * step
        const pump = el[`pump${n}`]
        const bottle = el[`bottle${n}`]
        return (
          <g key={n}>
            {/* pump -> bottle connector: light grey when neither is added */}
            <line
              x1={cx}
              y1={pumpY + 70 * pumpS}
              x2={cx}
              y2={bottleY + 1}
              stroke={pump?.state === 'absent' && bottle?.state === 'absent' ? STATE_COLORS.absent : CONNECTOR.stroke}
              strokeWidth={CONNECTOR.strokeWidth}
            />
            {pump && (
              <g transform={`translate(${cx - 30 * pumpS} ${pumpY}) scale(${pumpS})`}>
                <title>{pump.name}</title>
                <DosingPump x={0} y={0} state={pump.state} />
              </g>
            )}
            {bottle && (
              <g>
                <title>{bottle.name}</title>
                <FertilizerBottle
                  x={cx - 33 * bottleSx}
                  y={bottleY}
                  sx={bottleSx}
                  sy={bottleSy}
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

      {/* Overflow: the risen water as a translucent layer over everything
          between its surface and the normal line */}
      {level === 'overflow' && (
        <g pointerEvents="none">
          <defs>
            <linearGradient id={floodId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e55353" stopOpacity={0.35} />
              <stop offset="1" stopColor="#e55353" stopOpacity={0.2} />
            </linearGradient>
          </defs>
          <path d={`${wavePath(OVERFLOW_SURFACE)} V${SURFACE} H${TANK.left} Z`} fill={`url(#${floodId})`} />
          <path d={wavePath(OVERFLOW_SURFACE)} fill="none" stroke="#e55353" strokeWidth={2} />
        </g>
      )}
    </svg>
  )
}

export default AquariumInfoPanel

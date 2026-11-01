import React, { useMemo, useRef, useState } from 'react'
import { CButton, CButtonGroup, CFormCheck, CFormInput } from '@coreui/react'
import { useSeriesSource } from '../seriesSource'
import { PERIODS, gaugeValues, periodDomain, withDeviceValues } from '../gaugeModel'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-dashboard')

// History tab (AGENTS_TO_DO.md 2026-10-06): the aquarium devices that log
// their state, with checkboxes, on the left; on the right the checked
// ones over one shared time axis - sensor curves on top (each scaled to
// its own gauge range, so different units share one chart; hover shows
// the real values), activity strips below (on/off, pump power).
// Period: the gauge periods plus a custom range.
// The curves come from seriesSource.jsx: the aquarium's own history (live)
// or the demo shapes (demo mode).

// Sensors - `gauge` element id + value key (gaugeModel.js); `off` =
// unchecked by default. `series` = the history key ("<gauge>.<value>",
// written by the base process - plugins/aquarium/gauges.ts).
const SENSORS = [
  { id: 'temp', gauge: 'temp', key: 'main', label: tr('Temperature'), color: '#e55353' },
  { id: 'o2', gauge: 'o2', key: 'main', label: 'O2', color: '#2f7fe6' },
  { id: 'ph', gauge: 'ph', key: 'main', label: 'pH', color: '#8e44ad' },
  { id: 'ec', gauge: 'ec', key: 'main', label: tr('Conductivity (EC)'), color: '#16a085', off: true },
  { id: 'no3', gauge: 'no3', key: 'main', label: tr('Nitrate NO3'), color: '#65a30d', off: true },
  { id: 'nh4', gauge: 'nh4', key: 'main', label: tr('Ammonium NH4'), color: '#b45309', off: true },
  { id: 'flow', gauge: 'flow', key: 'main', label: tr('Flow'), color: '#0e7490' },
  { id: 'clogging', gauge: 'clogging', key: 'main', label: tr('Bio-filter clogging'), color: '#a16207', off: true },
  { id: 'supply', gauge: 'supply', key: 'main', label: tr('Supply pressure'), color: '#64748b', darkColor: '#94a3b8', off: true },
  { id: 'co2Pressure', gauge: 'co2Days', key: 'pressure', label: tr('CO2 storage'), color: '#1f2937', darkColor: '#cbd5e1' },
  { id: 'roomTemp', gauge: 'roomTemp', key: 'main', label: tr('Room temperature'), color: '#f97316', off: true },
  // fresh-water filter cartridges, share left (2026-10-10)
  ...[['1', '#94a3b8'], ['2', '#d6a85c'], ['3', '#475569', '#cbd5e1']].map(([n, color, darkColor]) => ({
    id: `cartridge${n}`, gauge: `cartridge${n}`, key: 'main', series: `cartridge${n}.level`, cartridge: true, color, darkColor,
  })),
  ...['1', '2', '3', '4', '5'].map((n) => ({ id: `bottle${n}`, gauge: `bottle${n}`, key: 'main', series: `bottle${n}.level`, bottle: true, off: true })),
].map((c) => ({ series: `${c.gauge}.${c.key}`, ...c }))
// Activities - a gauge's own on/off value, the pump power, or a device
// element's state (UV, dosing pumps).
const ACTIVITIES = [
  { id: 'heater', gauge: 'temp', key: 'heating', label: tr('Heater'), color: '#e55353' },
  { id: 'compressor', gauge: 'o2', key: 'aeration', label: tr('Compressor (O2)'), color: '#2f7fe6' },
  { id: 'co2Supply', gauge: 'co2Days', key: 'supply', label: tr('CO2 supply'), color: '#1f2937', darkColor: '#cbd5e1' },
  { id: 'pumpPower', gauge: 'flow', key: 'power', label: tr('Circulation pump power'), color: '#0e7490' },
  { id: 'uv', device: 'uv', activity: 'uv', series: 'uv.on', label: tr('UV sterilizer'), color: '#06b6d4' },
  ...['1', '2', '3', '4', '5'].map((n) => ({ id: `dosing${n}`, device: `pump${n}`, series: `pump${n}.on`, bottle: `bottle${n}`, activity: 'dosing' })),
].map((c) => ({ series: `${c.gauge}.${c.key}`, ...c }))
// The charts' style - the energy's and the heating's (the user, 2026-10-30; the black background of
// 2026-10-10 dropped): a light tinted background - the curves' field and the activities' strips - two
// light grey lines, the top and the bottom; a channel's `darkColor` replaces a colour too dark for the dark theme (CSS - it
// follows the theme as it switches).
const CHART = {
  line: 'var(--cui-border-color, #ccc)',
  strip: 'var(--cui-tertiary-bg, #f3f4f6)',
  cursor: 'var(--cui-body-color, #333)',
  boxBg: 'var(--cui-body-bg, #fff)',
  boxText: 'var(--cui-body-color, #333)',
}
const DARK_COLORS_CSS = [...SENSORS, ...ACTIVITIES]
  .filter((c) => c.darkColor)
  .map((c) => `[data-coreui-theme='dark'] .aq-history { --aq-line-${c.id}: ${c.darkColor} }`)
  .join('\n')
const PERIOD_OPTIONS = [...PERIODS.map((p) => ({ id: p.id, label: p.title })), { id: 'custom', label: tr('Custom') }]

const GUTTER = 150 // left: y labels / activity names
const WIDTH = 1000
const CURVES_H = 240
// the curves' 100 % line this far under the chart's top edge (its label's room)
const CURVES_TOP = 10
const ROW_H = 26
const AXIS_H = 22
const DAY = 24 * 3600 * 1000

const pad = (n) => String(n).padStart(2, '0')
const toInput = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
// Time-axis ticks on round local times: the smallest step from TICK_STEPS
// giving at most MAX_TICKS ticks, counted from local midnight (months:
// the 1st of each month).
const HOUR = 3600 * 1000
const TICK_STEPS = [HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY]
const MAX_TICKS = 8
const niceTicks = (start, end) => {
  const span = end - start
  const step = TICK_STEPS.find((s) => span / s <= MAX_TICKS)
  if (!step) {
    // months, every n-th
    const every = Math.max(1, Math.ceil(span / (30 * DAY) / MAX_TICKS))
    const d = new Date(start)
    d.setDate(1)
    d.setHours(0, 0, 0, 0)
    const ticks = []
    for (let m = 0; d.getTime() <= end; m++) {
      if (d.getTime() >= start && m % every === 0) ticks.push(d.getTime())
      d.setMonth(d.getMonth() + 1)
    }
    return ticks
  }
  const first = new Date(start)
  first.setHours(0, 0, 0, 0)
  const ticks = []
  for (let t = first.getTime(); t <= end; t += step) if (t >= start) ticks.push(t)
  return ticks
}
const tickLabel = (ms, span) => {
  const d = new Date(ms)
  if (span <= 2.5 * DAY) return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (span <= 100 * DAY) return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`
  return d.toLocaleString(undefined, { month: 'short' })
}

// The value object (demoSeries input) of a channel, from the elements.
const channelValue = (ch, el) => {
  if (ch.gauge) {
    const e = el[ch.gauge]
    if (!e) return null
    if (ch.bottle || ch.cartridge) return { key: 'main', value: e.state === 'absent' ? null : e.value, limits: e.limits, decimals: 0, unit: '%' }
    const v = gaugeValues(withDeviceValues(e, el)).find((x) => x.key === ch.key)
    return v && e.state !== 'absent' ? v : v && { ...v, value: null }
  }
  const state = el[ch.device]?.state ?? 'absent'
  return { key: ch.id, activity: ch.activity, onoff: true, value: state === 'absent' ? null : state === 'active' ? 1 : 0, limits: { min: 0, max: 1 } }
}

const HistoryTab = ({ elements }) => {
  const el = useMemo(() => Object.fromEntries(elements.map((e) => [e.id, e])), [elements])
  const named = (ch) => ({
    ...ch,
    label: ch.label ?? (ch.cartridge && el[ch.gauge] ? tr('{{name}} cartridge, left', { name: el[ch.gauge].name }) : null) ?? (ch.bottle && el[ch.bottle === true ? ch.gauge : ch.bottle] ? tr('Fertilizer {{fertilizer}}{{v1}}', { fertilizer: el[ch.bottle === true ? ch.gauge : ch.bottle].fertilizer, v1: ch.activity ? ' dosing' : ' level' }) : ch.id),
    color: ch.color ?? el[ch.bottle === true ? ch.gauge : ch.bottle]?.capColor ?? '#64748b',
  })
  const lineColor = (c) => (c.darkColor ? `var(--aq-line-${c.id}, ${c.color})` : c.color)
  const sensors = SENSORS.map(named)
  const activities = ACTIVITIES.map(named)
  const [checked, setChecked] = useState(() => new Set([...SENSORS, ...ACTIVITIES].filter((c) => !c.off).map((c) => c.id)))
  const [period, setPeriod] = useState('2d')
  const now = useMemo(() => Date.now(), [period])
  const [custom, setCustom] = useState(() => ({ start: now - 7 * DAY, end: now }))
  const [start, end] = period === 'custom' ? [custom.start, custom.end] : periodDomain(period, now)
  const range = { start, end: Math.max(end, start + 3600 * 1000) }
  const [hoverT, setHoverT] = useState(null)
  const svgRef = useRef(null)

  const toggle = (id) =>
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const source = useSeriesSource()
  const seriesOf = (ch) => {
    const v = channelValue(ch, el)
    if (!v || v.value == null) return null
    const points = source(ch.series, v, range, range.end)
    return points && points.length > 0 ? { v, points } : null
  }
  const shownSensors = sensors.filter((c) => checked.has(c.id)).map((c) => ({ ...c, data: seriesOf(c) })).filter((c) => c.data)
  const shownActivities = activities.filter((c) => checked.has(c.id)).map((c) => ({ ...c, data: seriesOf(c) })).filter((c) => c.data)

  const plotW = WIDTH - GUTTER
  const x = (t) => GUTTER + ((t - range.start) / (range.end - range.start)) * plotW
  const span = range.end - range.start
  const ticks = niceTicks(range.start, range.end)
  const activitiesTop = CURVES_H + AXIS_H + 10
  const height = activitiesTop + shownActivities.length * ROW_H + 6

  const onMove = (e) => {
    const rect = svgRef.current.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * WIDTH
    setHoverT(px < GUTTER ? null : range.start + ((px - GUTTER) / plotW) * span)
  }
  const valueAt = (points, t) => {
    if (!points.length) return null
    const i = Math.round(((t - range.start) / span) * (points.length - 1))
    return points[Math.max(0, Math.min(points.length - 1, i))].v
  }

  return (
    <div className="d-flex gap-3 flex-wrap flex-lg-nowrap aq-history">
      <style>{DARK_COLORS_CSS}</style>
      <div style={{ minWidth: '13rem' }}>
        {[
          [tr('Sensors'), sensors],
          [tr('Activity'), activities],
        ].map(([title, list]) => (
          <div key={title} className="mb-3">
            <div className="small text-uppercase fw-semibold text-body-secondary mb-1">{title}</div>
            {list.map((c) => (
              <CFormCheck
                key={c.id}
                id={`history-${c.id}`}
                checked={checked.has(c.id)}
                onChange={() => toggle(c.id)}
                label={
                  <span className="d-inline-flex align-items-center gap-2">
                    <span style={{ width: 12, height: 3, background: lineColor(c), display: 'inline-block' }} />
                    {c.label}
                  </span>
                }
              />
            ))}
          </div>
        ))}
      </div>
      <div className="flex-grow-1" style={{ minWidth: 0 }}>
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
          <CButtonGroup size="sm">
            {PERIOD_OPTIONS.map((p) => (
              <CButton key={p.id} color="secondary" variant={period === p.id ? undefined : 'outline'} onClick={() => setPeriod(p.id)}>
                {p.label}
              </CButton>
            ))}
          </CButtonGroup>
          {period === 'custom' && (
            <>
              <CFormInput
                size="sm"
                type="datetime-local"
                style={{ width: 'auto' }}
                value={toInput(custom.start)}
                onChange={(e) => e.target.value && setCustom((c) => ({ ...c, start: new Date(e.target.value).getTime() }))}
              />
              <span className="text-body-secondary">-</span>
              <CFormInput
                size="sm"
                type="datetime-local"
                style={{ width: 'auto' }}
                value={toInput(custom.end)}
                onChange={(e) => e.target.value && setCustom((c) => ({ ...c, end: new Date(e.target.value).getTime() }))}
              />
            </>
          )}
        </div>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${height}`}
          style={{ width: '100%', height: 'auto', display: 'block', fontFamily: 'inherit' }}
          onMouseMove={onMove}
          onMouseLeave={() => setHoverT(null)}
        >
          {/* the curves' field - lightly tinted, as the activities' strips (the user, 2026-10-30) */}
          {/* from the 100 % line down to the 0 % one - the curves' own range (their top CURVES_TOP off the edge) */}
          <rect x={GUTTER} y={CURVES_TOP} width={plotW} height={CURVES_H - CURVES_TOP} fill={CHART.strip} opacity={0.6} />
          {/* sensor curves, each on its own gauge range (0-100 %); the lines - the top and the bottom only */}
          {[0, 25, 50, 75, 100].map((p) => {
            const y = CURVES_H - (p / 100) * (CURVES_H - CURVES_TOP)
            return (
              <g key={p}>
                {(p === 0 || p === 100) && <line x1={GUTTER} y1={y} x2={WIDTH} y2={y} stroke={CHART.line} strokeWidth={1} />}
                <text x={GUTTER - 8} y={y + 4} textAnchor="end" fontSize={11} fill="var(--cui-secondary-color, #888)">
                  {p} %
                </text>
              </g>
            )
          })}
          {shownSensors.map((c) => {
            const { min, max } = c.data.v.limits
            const y = (v) => CURVES_H - ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (CURVES_H - CURVES_TOP)
            const d = c.data.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ')
            return <path key={c.id} d={d} fill="none" stroke={lineColor(c)} strokeWidth={1.8} strokeLinejoin="round" />
          })}
          {/* time axis */}
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={x(t)} y1={CURVES_H} x2={x(t)} y2={CURVES_H + 4} stroke="var(--cui-secondary-color, #888)" />
              <text x={Math.max(GUTTER + 14, Math.min(WIDTH - 14, x(t)))} y={CURVES_H + 16} textAnchor="middle" fontSize={11} fill="var(--cui-secondary-color, #888)">
                {tickLabel(t, span)}
              </text>
            </g>
          ))}
          {/* activity strips */}
          {shownActivities.map((c, i) => {
            const top = activitiesTop + i * ROW_H
            const h = ROW_H - 6
            const { min, max } = c.data.v.limits
            const y = (v) => top + h - ((v - min) / (max - min || 1)) * h
            const d = c.data.points.map((p, k) => (k ? `H${x(p.t).toFixed(1)} V${y(p.v).toFixed(1)}` : `M${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`)).join(' ')
            return (
              <g key={c.id}>
                <text x={GUTTER - 8} y={top + h / 2 + 4} textAnchor="end" fontSize={11} fill="var(--cui-body-color, #333)">
                  {c.label}
                </text>
                <rect x={GUTTER} y={top} width={plotW} height={h} fill={CHART.strip} opacity={0.6} />
                <path d={`${d} V${top + h} H${GUTTER} Z`} fill={lineColor(c)} opacity={0.35} />
                <path d={d} fill="none" stroke={lineColor(c)} strokeWidth={1.4} />
              </g>
            )
          })}
          {/* hover readout */}
          {hoverT != null && (
            <g pointerEvents="none">
              <line x1={x(hoverT)} y1={0} x2={x(hoverT)} y2={height} stroke={CHART.cursor} strokeOpacity={0.35} />
              {(() => {
                const lines = [
                  new Date(hoverT).toLocaleString(),
                  ...shownSensors.map((c) => {
                    const v = valueAt(c.data.points, hoverT)
                    return [c, `${c.label}: ${v == null ? '-' : v.toFixed(c.data.v.decimals ?? 1)} ${c.data.v.unit ?? ''}`]
                  }),
                ]
                const boxW = 230
                const bx = x(hoverT) + boxW + 12 > WIDTH ? x(hoverT) - boxW - 8 : x(hoverT) + 8
                return (
                  <g>
                    <rect x={bx} y={6} width={boxW} height={lines.length * 16 + 8} rx={4} fill={CHART.boxBg} stroke={CHART.line} opacity={0.95} />
                    {lines.map((line, i) =>
                      typeof line === 'string' ? (
                        <text key={i} x={bx + 8} y={22} fontSize={11} fontWeight={600} fill={CHART.boxText}>
                          {line}
                        </text>
                      ) : (
                        <text key={i} x={bx + 8} y={22 + i * 16} fontSize={11} fill={lineColor(line[0])}>
                          {line[1]}
                        </text>
                      ),
                    )}
                  </g>
                )
              })()}
            </g>
          )}
        </svg>
      </div>
    </div>
  )
}

export default HistoryTab

import React, { useEffect, useState } from 'react'
import { CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { request } from 'src/api/client'
import { roleMissing } from '../../../aquarium/gauges.ts'
import { useDashboardSource } from '../dashboardSource'
import { NARROW_ONLY, WIDE_ONLY, WIDE_ONLY_INLINE, cx } from 'src/components/table/narrow'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Statistic tab (AGENTS_TO_DO.md 2026-10-06): what the aquarium consumes -
// water, CO2, each fertilizer, electricity per device - today, this month
// and this year. Live (2026-10-09): GET /aquarium-statistics over the
// aquarium's history (counters' growth, CO2 storage pressure drops
// converted to grams, energy from the per-device power samples). Without a
// live aquarium - the dashboard source's statistics (dashboardSource.jsx -
// the demo's fixed rates).

const startOf = (unit) => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  if (unit !== 'day') d.setDate(1)
  if (unit === 'year') d.setMonth(0)
  return d.getTime()
}
// [label, unit, the label on a phone]
const LIVE_PERIODS = [
  [t('Today'), 'day', t('Today')],
  [t('This month'), 'month', t('Month')],
  [t('This year'), 'year', t('Year')],
]
// [energy key, name, the device role it needs (null - the light module)]
const ENERGY = [
  ['light', t('Main Light'), null],
  ['heater', t('Heater'), 'heater'],
  ['pump', t('Circulation pump'), 'circulation-pump'],
  ['aerator', t('Air compressor'), 'aeration'],
  ['uv', t('UV sterilizer'), 'uv'],
  ['dosing', t('Fertilizer pumps'), 'pump-1'],
]

// Rows from the three periods' statistics: [group, name, unit, values[],
// decimals] - only what this aquarium has (its modules and devices).
const liveRows = (stats, live) => {
  const snap = live.snap
  const has = (role) => !roleMissing(snap, role)
  // CO2 gas mass per bar of storage pressure (gas phase, ~linear - answer 17)
  const gramsPerBar = ((((snap.equipment.co2StorageL ?? 100) / 1000) * 1e5) / (188.9 * 293)) * 1000
  const names = snap.dosing?.channels?.map((c) => c.name) ?? []
  const rows = []
  if (has('fresh-water-counter')) rows.push([t('Water'), t('Fresh water (water change)'), 'L', stats.map((s) => s.counters.freshL ?? 0), 1])
  // a liquid cylinder's pressure doesn't fall with use - its CO2 from the bubbles counted
  if (snap.co2 && snap.equipment.co2StorageType === 'liquid' && has('bubble-counter')) {
    rows.push(['CO2', t('CO2 (from the bubbles)'), 'g', stats.map((s) => ((s.counters.bubbles ?? 0) * snap.equipment.co2BubbleMg) / 1000), 0])
  } else if (snap.co2 && has('cylinder-pressure')) {
    rows.push(['CO2', t('CO2 (from the storage pressure)'), 'g', stats.map((s) => s.co2PressureDropBar * gramsPerBar), 0])
  }
  if (snap.dosing) {
    names.forEach((name, i) => {
      if (has(`pump-${i + 1}`)) rows.push([t('Fertilizers'), name, 'ml', stats.map((s) => s.counters[`dosed${i + 1}`] ?? 0), 1])
    })
  }
  ENERGY.forEach(([key, name, role]) => {
    if (role ? !has(role) : !snap.light) return
    rows.push([t('Electricity'), name, 'kWh', stats.map((s) => (s.energyWh[key] ?? 0) / 1000), 2])
  })
  return rows
}

const LiveStatistic = ({ live }) => {
  const [stats, setStats] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    const now = Date.now()
    Promise.all(
      LIVE_PERIODS.map(([, unit]) => request(`/aquarium-statistics?aquariumNodeId=${live.aquarium.id}&from=${startOf(unit)}&to=${now}`)),
    )
      .then(setStats)
      .catch((err) => setError(err.message))
  }, [live.aquarium.id])
  if (error) return <div className="text-danger">{error}</div>
  if (!stats) return <CSpinner size="sm" />
  return (
    <StatTable
      periods={LIVE_PERIODS.map(([label]) => label)}
      shortPeriods={LIVE_PERIODS.map(([, , short]) => short)}
      rows={liveRows(stats, live)}
    />
  )
}

// On a phone (components/table/narrow.jsx): no Unit column - the unit follows the name; the periods'
// short labels (`shortPeriods`) when given.
const StatTable = ({ periods, shortPeriods, rows }) => (
  <CTable small hover responsive className="align-middle mb-0">
    <CTableHead>
      <CTableRow>
        <CTableHeaderCell>{t('Resource')}</CTableHeaderCell>
        <CTableHeaderCell className={WIDE_ONLY}>{t('Unit')}</CTableHeaderCell>
        {periods.map((label, i) => (
          <CTableHeaderCell key={label} className="text-end">
            {shortPeriods ? (
              <>
                <span className={WIDE_ONLY_INLINE}>{label}</span>
                <span className={NARROW_ONLY}>{shortPeriods[i]}</span>
              </>
            ) : (
              label
            )}
          </CTableHeaderCell>
        ))}
      </CTableRow>
    </CTableHead>
    <CTableBody>
      {rows.map(([group, name, unit, values, decimals], i) => {
        const firstOfGroup = i === 0 || rows[i - 1][0] !== group
        return (
          <React.Fragment key={`${group}:${name}`}>
            {firstOfGroup && (
              <CTableRow>
                <CTableDataCell colSpan={2 + periods.length} className="small text-uppercase fw-semibold text-body-secondary pt-3">
                  {group}
                </CTableDataCell>
              </CTableRow>
            )}
            <CTableRow>
              <CTableDataCell className="ps-3">
                {name}
                <span className={cx(NARROW_ONLY, 'text-body-secondary')}>, {unit}</span>
              </CTableDataCell>
              <CTableDataCell className={cx(WIDE_ONLY, 'text-body-secondary')}>{unit}</CTableDataCell>
              {values.map((v, j) => (
                <CTableDataCell key={j} className="text-end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {v.toFixed(decimals)}
                </CTableDataCell>
              ))}
            </CTableRow>
          </React.Fragment>
        )
      })}
    </CTableBody>
  </CTable>
)

// `live` - useAquariumLive's result, absent without an aquarium.
const StatisticTab = ({ live }) => {
  const { statistics } = useDashboardSource()
  if (live?.aquarium) return <LiveStatistic live={live} />
  const stats = statistics?.()
  return stats ? <StatTable periods={stats.periods} rows={stats.rows} /> : null
}

export default StatisticTab

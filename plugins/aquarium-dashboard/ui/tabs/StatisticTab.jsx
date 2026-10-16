import React, { useEffect, useState } from 'react'
import { CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { request } from 'src/api/client'
import { roleMissing } from '../../../aquarium/gauges.ts'

// Statistic tab (AGENTS_TO_DO.md 2026-10-06): what the aquarium consumes -
// water, CO2, each fertilizer, electricity per device - today, this month
// and this year. Live (2026-10-09): GET /aquarium-statistics over the
// aquarium's history (counters' growth, CO2 storage pressure drops
// converted to grams, energy from the per-device power samples). The demo
// keeps its fixed daily rates (DEMO_RATES).

// [group, name, unit, per day, decimals]
const DEMO_RATES = [
  ['Water', 'Fresh water refill', 'L', 4.2, 1],
  ['CO2', 'CO2', 'g', 11.5, 0],
  ['Fertilizers', 'N', 'ml', 3.0, 1],
  ['Fertilizers', 'P', 'ml', 1.2, 1],
  ['Fertilizers', 'K', 'ml', 2.4, 1],
  ['Fertilizers', 'Fe', 'ml', 0.8, 1],
  ['Fertilizers', 'Micro', 'ml', 1.0, 1],
  ['Electricity', 'Main Light', 'kWh', 0.6, 2],
  ['Electricity', 'Heater', 'kWh', 0.35, 2],
  ['Electricity', 'Circulation pump', 'kWh', 0.68, 2],
  ['Electricity', 'Air compressor', 'kWh', 0.05, 2],
  ['Electricity', 'UV sterilizer', 'kWh', 0.03, 2],
  ['Other', 'Filter cartridges', 'pcs', 1 / 180, 2],
]

const startOf = (unit) => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  if (unit !== 'day') d.setDate(1)
  if (unit === 'year') d.setMonth(0)
  return d.getTime()
}
const LIVE_PERIODS = [
  ['Today', 'day'],
  ['This month', 'month'],
  ['This year', 'year'],
]
// [energy key, name, the device role it needs (null - the light module)]
const ENERGY = [
  ['light', 'Main Light', null],
  ['heater', 'Heater', 'heater'],
  ['pump', 'Circulation pump', 'circulation-pump'],
  ['aerator', 'Air compressor', 'aeration'],
  ['uv', 'UV sterilizer', 'uv'],
  ['dosing', 'Fertilizer pumps', 'pump-1'],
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
  if (has('fresh-water-counter')) rows.push(['Water', 'Fresh water (water change)', 'L', stats.map((s) => s.counters.freshL ?? 0), 1])
  // a liquid cylinder's pressure doesn't fall with use - its CO2 from the bubbles counted
  if (snap.co2 && snap.equipment.co2StorageType === 'liquid' && has('bubble-counter')) {
    rows.push(['CO2', 'CO2 (from the bubbles)', 'g', stats.map((s) => ((s.counters.bubbles ?? 0) * snap.equipment.co2BubbleMg) / 1000), 0])
  } else if (snap.co2 && has('cylinder-pressure')) {
    rows.push(['CO2', 'CO2 (from the storage pressure)', 'g', stats.map((s) => s.co2PressureDropBar * gramsPerBar), 0])
  }
  if (snap.dosing) {
    names.forEach((name, i) => {
      if (has(`pump-${i + 1}`)) rows.push(['Fertilizers', name, 'ml', stats.map((s) => s.counters[`dosed${i + 1}`] ?? 0), 1])
    })
  }
  ENERGY.forEach(([key, name, role]) => {
    if (role ? !has(role) : !snap.light) return
    rows.push(['Electricity', name, 'kWh', stats.map((s) => (s.energyWh[key] ?? 0) / 1000), 2])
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
  return <StatTable periods={LIVE_PERIODS.map(([label]) => label)} rows={liveRows(stats, live)} />
}

const StatTable = ({ periods, rows }) => (
  <CTable small hover responsive className="align-middle mb-0">
    <CTableHead>
      <CTableRow>
        <CTableHeaderCell>Resource</CTableHeaderCell>
        <CTableHeaderCell>Unit</CTableHeaderCell>
        {periods.map((label) => (
          <CTableHeaderCell key={label} className="text-end">
            {label}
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
              <CTableDataCell className="ps-3">{name}</CTableDataCell>
              <CTableDataCell className="text-body-secondary">{unit}</CTableDataCell>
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

// `live` - useAquariumLive's result, absent in the demo.
const StatisticTab = ({ live }) => {
  if (live?.aquarium) return <LiveStatistic live={live} />
  const now = new Date()
  const dayFraction = (now.getHours() * 60 + now.getMinutes()) / 1440
  const dayOfMonth = now.getDate() - 1 + dayFraction
  const yearStart = new Date(now.getFullYear(), 0, 1)
  const dayOfYear = (now - yearStart) / (24 * 3600 * 1000)
  const periods = [
    ['Today', dayFraction],
    ['This month', dayOfMonth],
    ['This year', dayOfYear],
  ]
  return (
    <StatTable
      periods={periods.map(([label]) => label)}
      rows={DEMO_RATES.map(([group, name, unit, rate, decimals]) => [group, name, unit, periods.map(([, days]) => rate * days), decimals])}
    />
  )
}

export default StatisticTab

import React from 'react'
import { CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'

// Statistic tab (AGENTS_TO_DO.md 2026-10-06): what the aquarium consumes -
// water, CO2, each fertilizer, electricity per device - today, this month
// and this year. Temporary: demo daily rates (DEMO_RATES) spread over the
// calendar, until consumption is logged for real.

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

const StatisticTab = () => {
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
    <CTable small hover responsive className="align-middle mb-0">
      <CTableHead>
        <CTableRow>
          <CTableHeaderCell>Resource</CTableHeaderCell>
          <CTableHeaderCell>Unit</CTableHeaderCell>
          {periods.map(([label]) => (
            <CTableHeaderCell key={label} className="text-end">
              {label}
            </CTableHeaderCell>
          ))}
        </CTableRow>
      </CTableHead>
      <CTableBody>
        {DEMO_RATES.map(([group, name, unit, rate, decimals], i) => {
          const firstOfGroup = i === 0 || DEMO_RATES[i - 1][0] !== group
          return (
            <React.Fragment key={name}>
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
                {periods.map(([label, days]) => (
                  <CTableDataCell key={label} className="text-end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {(rate * days).toFixed(decimals)}
                  </CTableDataCell>
                ))}
              </CTableRow>
            </React.Fragment>
          )
        })}
      </CTableBody>
    </CTable>
  )
}

export default StatisticTab

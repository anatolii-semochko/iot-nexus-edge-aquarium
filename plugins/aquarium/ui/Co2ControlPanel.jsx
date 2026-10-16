import React from 'react'
import { CBadge, CCol, CRow, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import { PanelFrame, Stat } from './fields'

/**
 * Expandable-row panel of "aquarium-co2-control" (AGENTS_TO_DO.md
 * 2026-10-09) - live state from co2.ts's metrics and the last two
 * weeks of storage pressure / bubbles (the data days-left and later
 * analysis are computed from).
 */

const MODE_LABEL = { phDrop: 'pH drop', ph: 'pH target', co2: 'CO2 mg/L', schedule: 'schedule' }
const fmt = (v, d = 2) => (typeof v === 'number' ? v.toFixed(d) : null)

const Co2ControlPanel = ({ process }) => {
  const live = useProcessLiveState(process.id)
  const m = live.metrics ?? process.metrics ?? {}
  const w = m.window ?? {}
  return (
    <PanelFrame>
      <CRow className="g-2">
        <CCol md={6} xl={4}>
          <div className="border rounded p-2 h-100">
            <div className="d-flex justify-content-between mb-1">
              <span className="fw-semibold">CO2 injection</span>
              <CBadge color={m.valveOpen ? 'success' : 'secondary'}>{m.valveOpen ? 'valve open' : 'valve closed'}</CBadge>
            </div>
            <Stat
              label="Mode"
              value={`${MODE_LABEL[m.mode] ?? m.mode ?? '-'}${m.effectiveMode && m.effectiveMode !== m.mode ? ` -> ${MODE_LABEL[m.effectiveMode]}` : ''}`}
            />
            <Stat
              label="Window"
              value={w.fromLight ? `${w.on}-${w.off} (from the light)` : (w.schedule ?? []).map((x) => `${x.on}-${x.off}`).join(', ')}
            />
            <Stat label="pH" value={fmt(m.ph)} />
            <Stat label="Target" value={m.target ? `${m.target.close}-${m.target.open}` : null} unit="pH" />
            <Stat label="Baseline today" value={m.baseline ? `${fmt(m.baseline.ph)} (${m.baseline.date})` : null} />
            {m.kh !== null && m.kh !== undefined && <Stat label="KH used" value={m.kh} unit="dKH" />}
            <div className="small text-body-secondary mt-1">{m.reason}</div>
          </div>
        </CCol>
        <CCol md={6} xl={4}>
          <div className="border rounded p-2 h-100">
            <div className="fw-semibold mb-1">Storage & bubbles</div>
            <Stat label="Pressure" value={fmt(m.storageBar)} unit="bar" />
            <Stat label="Left" value={fmt(m.storagePercent, 1)} unit="%" />
            <Stat label="Days left (trend)" value={m.daysLeft} />
            <Stat label="Bubbles now" value={m.bubblesPerMin} unit="/min" />
            <Stat label="Bubbles today" value={m.bubblesToday} />
          </div>
        </CCol>
        <CCol md={12} xl={4}>
          <div className="border rounded p-2 h-100">
            <div className="fw-semibold mb-1">Daily</div>
            <CTable small className="mb-0">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell>Date</CTableHeaderCell>
                  <CTableHeaderCell className="text-end">Pressure, bar</CTableHeaderCell>
                  <CTableHeaderCell className="text-end">Bubbles</CTableHeaderCell>
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {[...(m.daily ?? [])].reverse().map((d) => (
                  <CTableRow key={d.date}>
                    <CTableDataCell>{d.date}</CTableDataCell>
                    <CTableDataCell className="text-end">{fmt(d.bar)}</CTableDataCell>
                    <CTableDataCell className="text-end">{d.bubbles}</CTableDataCell>
                  </CTableRow>
                ))}
              </CTableBody>
            </CTable>
          </div>
        </CCol>
      </CRow>
    </PanelFrame>
  )
}

export default Co2ControlPanel

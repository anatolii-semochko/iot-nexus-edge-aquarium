import React, { useState } from 'react'
import { CAlert, CBadge, CButton, CCol, CProgress, CRow } from '@coreui/react'
import { api } from 'src/api/client'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import { withControlDefaults } from '../controlConfig.ts'
import { sendAction, Stat } from './fields'
import TestsAndCalibrationCard from './TestsAndCalibrationCard'

/**
 * Expandable-row panel of the "aquarium-control" process kind
 * (AGENTS_TO_DO.md 2026-10-09) - the live state the process publishes
 * (process metrics, control.ts's setMetrics) and the one-shot service
 * commands (`config.actionRequest`): flow calibration, filter cleaned,
 * cartridge / UV lamp replaced, treatment start/stop, and the optional
 * filter's in-line switch (the person turns the bypass valve, then says
 * so here).
 */

const fmt = (v, digits = 0) => (typeof v === 'number' ? v.toFixed(digits) : null)
const when = (ms) => (ms ? new Date(ms).toLocaleString() : 'never')

const Card = ({ title, children, right }) => (
  <div className="border rounded p-2 h-100">
    <div className="d-flex justify-content-between align-items-center mb-1">
      <span className="fw-semibold">{title}</span>
      {right}
    </div>
    {children}
  </div>
)

const AquariumControlPanel = ({ process }) => {
  const live = useProcessLiveState(process.id)
  const m = live.metrics ?? process.metrics ?? {}
  const cfg = withControlDefaults(process.config ?? {})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const run = async (fn) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const action = (name) => run(() => sendAction(process.id, name))
  const setInLine = (inLine) => run(() => api.setProcessConfig(process.id, { optionalFilter: { ...cfg.optionalFilter, inLine } }))

  const filterName = cfg.optionalFilter.name || 'Optional filter'
  const calibrating = Boolean(m.calibration)
  const levelTone = m.level === 'normal' ? 'success' : 'danger'

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CRow className="g-2">
        <CCol md={6} xl={4}>
          <Card title="Water" right={<CBadge color={levelTone}>Level: {m.level ?? '-'}</CBadge>}>
            <Stat label="Water temperature" value={fmt(m.waterTemp, 2)} unit="C" tone={m.waterTemp === null ? 'danger' : undefined} />
            <Stat label="Room temperature" value={fmt(m.roomTemp, 1)} unit="C" />
            <Stat label={`Heater (${cfg.heater.onBelow}-${cfg.heater.offAbove} C)`} value={m.heaterOn ? 'ON' : 'off'} tone={m.heaterBlocked ? 'warning' : undefined} />
            {m.heaterBlocked && <div className="small text-warning">Blocked: {m.heaterBlocked}</div>}
          </Card>
        </CCol>

        <CCol md={6} xl={4}>
          <Card title="Circulation">
            <Stat label="Flow / target" value={m.flowLph !== undefined ? `${fmt(m.flowLph) ?? '-'} / ${m.targetFlowLph}` : null} unit="L/h" />
            <Stat label="Pump power" value={fmt(m.pumpPower, 1)} unit="%" />
            <Stat label="Biofilter clogging" value={fmt(m.clogPercent, 1)} unit="%" />
            <Stat label={`Path`} value={m.optionalFilterInLine ? `through ${filterName}` : 'bypass'} />
            <div className="small text-body-secondary mt-1">
              Calibrated: biofilter {when(m.curves?.clean)}
              {cfg.optionalFilter.present && <>, with {filterName} {when(m.curves?.optional)}</>}
            </div>
            {calibrating ? (
              <div className="mt-2">
                <div className="small mb-1">
                  Calibrating ({m.calibration.inLine ? `with ${filterName}` : 'biofilter only'}) -{' '}
                  {m.calibration.phase === 'settle' ? 'stopping the pump...' : 'sweeping 0-100 %'}
                </div>
                <CProgress value={Math.round((m.calibration.progress ?? 0) * 100)} className="mb-2" />
                <CButton size="sm" color="secondary" variant="outline" disabled={busy} onClick={() => action('cancelCalibration')}>
                  Cancel calibration
                </CButton>
              </div>
            ) : (
              <div className="d-flex flex-wrap gap-1 mt-2">
                <CButton size="sm" color="primary" variant="outline" disabled={busy} onClick={() => action('filterCleaned')} title="Records the flow curve of a clean filter (the 100 % reference for clogging)">
                  Filter cleaned - calibrate
                </CButton>
                {cfg.optionalFilter.present && (
                  <CButton size="sm" color="secondary" variant="outline" disabled={busy} onClick={() => setInLine(!m.optionalFilterInLine)}>
                    {m.optionalFilterInLine ? `${filterName}: back to bypass` : `${filterName}: put in line`}
                  </CButton>
                )}
              </div>
            )}
          </Card>
        </CCol>

        <CCol md={6} xl={4}>
          <Card title="Water change">
            <Stat label="Daily" value={`${cfg.waterChange.dailyPercent} %, ${cfg.waterChange.times.length} doses of ${fmt(m.dosePerSlotL, 1) ?? '-'} L`} />
            <Stat label="Now" value={m.dose ? `dosing ${fmt(m.dose.doseL, 1)} L (${m.dose.slot})` : 'idle'} />
            <Stat label="Supply pressure" value={fmt(m.supplyBar, 2)} unit="bar" />
            <Stat label="Fresh water total" value={fmt(m.freshTotalL, 1)} unit="L" />
            {(m.cartridges ?? []).map((c, i) => (
              <div key={i} className="d-flex align-items-center gap-2">
                <div className="flex-grow-1">
                  <Stat
                    label={`${c.name || `Cartridge ${i + 1}`} left`}
                    value={c.leftL === null ? null : `${Math.max(0, c.leftL)} L, ${c.daysLeft ?? '-'} d`}
                    tone={c.zone === 'error' ? 'danger' : c.zone === 'warning' ? 'warning' : undefined}
                  />
                </div>
                <CButton size="sm" color="secondary" variant="outline" className="py-0" disabled={busy} onClick={() => run(() => sendAction(process.id, 'cartridgeReplaced', { index: i }))}>
                  Replaced
                </CButton>
              </div>
            ))}
          </Card>
        </CCol>

        <CCol md={6} xl={4}>
          <Card title="Aeration">
            <Stat label="Compressor" value={m.aerationOn ? 'ON' : 'off'} />
            <Stat label="Controlled by" value={m.aerationBy} />
          </Card>
        </CCol>

        <CCol md={6} xl={4}>
          <Card title="UV sterilizer" right={m.treatmentUntil ? <CBadge color="warning">Treatment</CBadge> : null}>
            <Stat label="Lamp" value={m.uvOn ? 'ON' : 'off'} />
            <Stat label="Lamp life left" value={m.uvLampHoursLeft} unit="h" />
            {m.treatmentUntil && <Stat label="Treatment until" value={when(m.treatmentUntil)} />}
            <div className="d-flex flex-wrap gap-1 mt-2">
              <CButton size="sm" color="secondary" variant="outline" disabled={busy} onClick={() => action('uvLampReplaced')}>
                Lamp replaced
              </CButton>
              {m.treatmentUntil ? (
                <CButton size="sm" color="warning" variant="outline" disabled={busy} onClick={() => action('treatmentStop')}>
                  Stop treatment
                </CButton>
              ) : (
                <CButton
                  size="sm"
                  color="warning"
                  variant="outline"
                  disabled={busy}
                  onClick={() => action('treatmentStart')}
                  title={`UV on the treatment schedule for ${cfg.treatment.days} days; put ${filterName} in line`}
                >
                  Start treatment
                </CButton>
              )}
            </div>
          </Card>
        </CCol>

        <CCol xs={12}>
          <TestsAndCalibrationCard aquariumNodeId={process.node_id} services={m.services} />
        </CCol>
      </CRow>
    </div>
  )
}

export default AquariumControlPanel

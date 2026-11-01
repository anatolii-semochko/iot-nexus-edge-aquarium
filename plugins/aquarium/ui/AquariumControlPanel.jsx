import React, { useState } from 'react'
import { CAlert, CBadge, CButton, CCol, CProgress, CRow } from '@coreui/react'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import { optionalFiltersOf, optionalPackName, withControlDefaults } from '../controlConfig.ts'
import { PanelFrame, sendAction, Stat } from './fields'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium')

/**
 * Expandable-row panel of the "aquarium-control" process kind
 * (AGENTS_TO_DO.md 2026-10-09) - the live state the process publishes
 * (process metrics, control.ts's setMetrics). Read-only since 2026-10-14:
 * the maintenance (cleaning, replacements with the new part's resource,
 * calibrations, the optional filter's path, manual tests) is done on the
 * aquarium dashboard - its MAINTENANCE labels and Service popup - one
 * place; only a running flow calibration can be cancelled here.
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

  const optional = optionalFiltersOf(cfg.filters).length > 0
  const filterName = optionalPackName(cfg.filters)
  const calibrating = Boolean(m.calibration)
  const levelTone = m.level === 'normal' ? 'success' : 'danger'

  return (
    <PanelFrame>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CRow className="g-2">
        <CCol md={6} xl={4}>
          <Card title={t('Water')} right={<CBadge color={levelTone}>{t('Level:')} {m.level ?? '-'}</CBadge>}>
            <Stat label={t('Water temperature')} value={fmt(m.waterTemp, 2)} unit="C" tone={m.waterTemp === null ? 'danger' : undefined} />
            <Stat label={t('Room temperature')} value={fmt(m.roomTemp, 1)} unit="C" />
            <Stat
              label={t('Heater ({{onBelow}}-{{offAbove}} C)', { onBelow: cfg.heater.onBelow, offAbove: cfg.heater.offAbove })}
              value={m.heaterOn ? 'ON' : 'off'}
              tone={m.heaterBlocked ? 'warning' : undefined}
            />
            {m.heaterBlocked && <div className="small text-warning">{t('Blocked:')} {m.heaterBlocked}</div>}
          </Card>
        </CCol>

        <CCol md={6} xl={4}>
          <Card title={t('Circulation')}>
            <Stat
              label={t('Flow / target')}
              value={m.flowLph !== undefined ? `${fmt(m.flowLph) ?? '-'} / ${m.targetFlowLph}` : null}
              unit="L/h"
            />
            <Stat label={t('Pump power')} value={fmt(m.pumpPower, 1)} unit="%" />
            <Stat label={t('Biofilter clogging')} value={fmt(m.clogPercent, 1)} unit="%" />
            <Stat label={t('Path')} value={m.optionalFilterInLine ? `through ${filterName}` : 'bypass'} />
            <div className="small text-body-secondary mt-1">
              {t('Calibrated: biofilter')} {when(m.curves?.clean)}
              {optional && cfg.optionalFilter.present && (
                <>
                  {t(', with')} {filterName} {when(m.curves?.optional)}
                </>
              )}
            </div>
            {calibrating ? (
              <div className="mt-2">
                <div className="small mb-1">
                  {t('Calibrating (')}{m.calibration.inLine ? t('with {{filterName}}', { filterName }) : t('biofilter only')}) -{' '}
                  {m.calibration.phase === 'settle' ? t('stopping the pump...') : t('sweeping 0-100 %')}
                </div>
                <CProgress value={Math.round((m.calibration.progress ?? 0) * 100)} className="mb-2" />
                <CButton size="sm" color="secondary" variant="outline" disabled={busy} onClick={() => action('cancelCalibration')}>
                  {t('Cancel calibration')}
                </CButton>
              </div>
            ) : null}
          </Card>
        </CCol>

        <CCol md={6} xl={4}>
          <Card title={t('Water change')}>
            <Stat
              label={t('Daily')}
              value={`${cfg.waterChange.dailyPercent} %, ${cfg.waterChange.times.length} doses of ${fmt(m.dosePerSlotL, 1) ?? '-'} L`}
            />
            <Stat label={t('Now')} value={m.dose ? `dosing ${fmt(m.dose.doseL, 1)} L (${m.dose.slot})` : 'idle'} />
            <Stat label={t('Supply pressure')} value={fmt(m.supplyBar, 2)} unit="bar" />
            <Stat label={t('Fresh water total')} value={fmt(m.freshTotalL, 1)} unit="L" />
            {(m.cartridges ?? []).map((c, i) => (
              <div key={i} className="d-flex align-items-center gap-2">
                <div className="flex-grow-1">
                  <Stat
                    label={t('{{v0}} left', { v0: c.name || `Cartridge ${i + 1}` })}
                    value={c.leftL === null ? null : `${Math.max(0, c.leftL)} L, ${c.daysLeft ?? '-'} d`}
                    tone={c.zone === 'error' ? 'danger' : c.zone === 'warning' ? 'warning' : undefined}
                  />
                </div>
              </div>
            ))}
          </Card>
        </CCol>

        <CCol md={6} xl={4}>
          <Card title={t('Aeration')}>
            <Stat label={t('Compressor')} value={m.aerationOn ? 'ON' : 'off'} />
            <Stat label={t('Controlled by')} value={m.aerationBy} />
          </Card>
        </CCol>

        <CCol md={6} xl={4}>
          <Card title={t('UV sterilizer')}>
            <Stat label={t('Lamp')} value={m.uvOn ? 'ON' : 'off'} />
            <Stat label={t('Lamp life left')} value={m.uvLampHoursLeft} unit="h" />
          </Card>
        </CCol>

        <CCol xs={12}>
          <div className="small text-body-secondary">
            {t('Maintenance - cleaning, replacements, calibrations, manual tests - on the aquarium dashboard (its MAINTENANCE labels and the Service popup).')}
          </div>
        </CCol>
      </CRow>
    </PanelFrame>
  )
}

export default AquariumControlPanel

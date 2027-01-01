import React, { useState } from 'react'
import { CAlert, CButton, CFormInput, CModal, CModalBody, CModalHeader, CModalTitle, CSpinner } from '@coreui/react'
import { api } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import { withControlDefaults } from '../../aquarium/controlConfig.ts'
import { sendAction } from '../../aquarium/ui/fields'
import { ManualTests, ProbeCalibration } from '../../aquarium/ui/TestsAndCalibrationCard'
import { formatValue } from './gaugeModel'
import { FlowCalibration } from './tabs/CalibrationTab'
import { Field, Unit } from './tabs/formParts'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The maintenance popup of one item of the cabinet's MAINTENANCE list
// (AGENTS_TO_DO.md 2026-10-13; it replaced the Tasks popup): its label
// opens what the item needs -
// - manual water tests: entering a test; probe calibration: the wizard;
// - a fresh-water cartridge / the UV lamp: replaced, with the new one's
//   resource (each may differ - entered at every replacement, prefilled
//   with the last one);
// - the bio-filter: cleaned (recorded by hand - switching the optional
//   filter would fool an automatic guess), then optionally the flow curve;
// - the CO2 storage and the fertilizer bottles: their state - a refill is
//   recognized by the pressure / level rising (the processes, logic step).

const TITLES = {
  tests: t('Manual water tests'),
  calibration: t('Probe calibration'),
  uvLamp: t('UV lamp replacement'),
  bioFilter: t('Bio-filter cleaning'),
  co2: t('CO2 storage'),
}

const Stat = ({ label, children }) => (
  <div className="d-flex justify-content-between gap-3 border-bottom py-1">
    <span className="text-body-secondary">{label}</span>
    <span className="fw-semibold text-end">{children}</span>
  </div>
)

// "Replaced" with the new part's resource.
const Replacement = ({ label, unit, initial, busy, onReplace }) => {
  const [value, setValue] = useState(initial ?? '')
  const ok = Number(value) > 0
  return (
    <div className="d-flex align-items-end gap-2 mt-3">
      <Field label={label}>
        <Unit unit={unit}>
          <CFormInput type="number" min={1} value={value} onChange={(e) => setValue(e.target.value)} aria-label={label} />
        </Unit>
      </Field>
      <CButton color="primary" disabled={busy || !ok} onClick={() => onReplace(Number(value))}>
        {t('Replaced')}
      </CButton>
    </div>
  )
}

const MaintenancePopup = ({ visible, item, live, elements, onClose }) => {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const [calibrate, setCalibrate] = useState(false)
  if (!visible || !item || !live) return null
  const el = Object.fromEntries(elements.map((e) => [e.id, e]))
  const control = live.control
  const cfg = withControlDefaults(control?.config ?? {})
  const m = control?.metrics ?? {}

  const run = async (work, message) => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      await work()
      setDone(message)
      live.refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const close = () => {
    setDone(null)
    setError(null)
    setCalibrate(false)
    onClose()
  }

  let title = TITLES[item] ?? ''
  let body = null
  if (live.remote && (item === 'tests' || item === 'calibration')) {
    body = <div className="text-body-secondary">{t('Entered on site - in the aquarium\'s own system, where its records are.')}</div>
  } else if (item === 'tests') {
    body = <ManualTests aquariumNodeId={live.aquarium.id} services={m.services} />
  } else if (item === 'calibration') {
    body = <ProbeCalibration aquariumNodeId={live.aquarium.id} services={m.services} onSaved={live.refresh} />
  } else if (item.startsWith('cartridge')) {
    const i = Number(item.slice('cartridge'.length)) - 1
    const c = cfg.cartridge.list[i]
    const e = el[item]
    title = t('Water filter: {{v0}} cartridge', { v0: c?.name || `Cartridge ${i + 1}` })
    body = c && (
      <>
        <Stat label={t('Left')}>{e?.leftL != null ? t('{{max}} L of {{capacityL}} L', { max: Math.max(0, Math.round(e.leftL)), capacityL: c.capacityL }) : '-'}</Stat>
        <Stat label={t('Days left')}>{e?.daysLeft != null ? Math.round(e.daysLeft) : '-'}</Stat>
        <Replacement
          label={t('The new cartridge\'s resource')}
          unit="L"
          initial={c.capacityL}
          busy={busy}
          onReplace={(capacityL) =>
            run(async () => {
              const list = cfg.cartridge.list.map((x, j) => (j === i ? { ...x, capacityL } : x))
              await api.setProcessConfig(control.id, { cartridge: { ...cfg.cartridge, list } })
              await sendAction(control.id, 'cartridgeReplaced', { index: i })
            }, t('Recorded - the counter starts again'))
          }
        />
      </>
    )
  } else if (item === 'uvLamp') {
    body = (
      <>
        <Stat label={t('Lamp hours left')}>
          {m.uvLampHoursLeft != null ? t('{{round}} of {{lampLifeHours}} h', { round: Math.round(m.uvLampHoursLeft), lampLifeHours: cfg.uv.lampLifeHours }) : '-'}
        </Stat>
        <Replacement
          label={t('The new lamp\'s life')}
          unit="h"
          initial={cfg.uv.lampLifeHours}
          busy={busy}
          onReplace={(lampLifeHours) =>
            run(async () => {
              await api.setProcessConfig(control.id, { uv: { ...cfg.uv, lampLifeHours } })
              await sendAction(control.id, 'uvLampReplaced')
            }, t('Recorded - the lamp hours start again'))
          }
        />
      </>
    )
  } else if (item === 'bioFilter') {
    body = (
      <>
        <Stat label={t('Clogging')}>{el.clogging?.value != null ? `${Math.round(el.clogging.value)} %` : '-'}</Stat>
        <Stat label={t('Last cleaned')}>{m.filterCleanedAt ? formatSmartDateTime(m.filterCleanedAt) : t('not recorded')}</Stat>
        <div className="d-flex justify-content-end gap-2 mt-3">
          <CButton
            color="primary"
            disabled={busy}
            onClick={() => run(() => sendAction(control.id, 'filterCleaned'), t('Cleaning recorded'))}
            title={t('Record that the bio-filter has been cleaned')}
          >
            {t('Filter cleaned')}
          </CButton>
          {!live.remote && (
            <CButton color="secondary" variant="outline" disabled={busy} onClick={() => setCalibrate(!calibrate)}>
              {calibrate ? t('Hide the calibration') : t('Calibrate the flow curve (optional)')}
            </CButton>
          )}
        </div>
        {calibrate && (
          <div className="border-top mt-3 pt-3">
            <FlowCalibration live={live} />
          </div>
        )}
      </>
    )
  } else if (item === 'co2') {
    const pressure = el.co2Days?.extra?.find((x) => x.key === 'pressure')
    body = (
      <>
        <Stat label={t('Cylinder pressure')}>{pressure?.value != null ? `${formatValue(pressure)} bar` : '-'}</Stat>
        <Stat label={t('Days left')}>{el.co2Days?.value != null ? Math.round(el.co2Days.value) : '-'}</Stat>
        {live.co2?.metrics?.storageKgLeft != null && <Stat label={t('CO2 left')}>{`${live.co2.metrics.storageKgLeft} kg`}</Stat>}
        <Stat label={t('Last refill')}>{live.co2?.metrics?.refillAt ? formatSmartDateTime(live.co2.metrics.refillAt) : t('not seen yet')}</Stat>
        <div className="small text-body-secondary mt-3">
          {live.co2?.metrics?.storageType === 'liquid'
            ? t('Replace or refill the cylinder, then record it - a liquid cylinder\'s pressure barely changes, the CO2 left is counted again from full.')
            : t('Refill or replace the cylinder. A refill - partial or full - is recognized by the pressure rising; or record it here.')}
        </div>
        <div className="d-flex justify-content-end mt-3">
          <CButton
            color="primary"
            disabled={busy || !live.co2}
            onClick={() => run(() => sendAction(live.co2.id, 'cylinderReplaced'), t('Cylinder replacement recorded'))}
            title={t('Record a new or refilled cylinder - the CO2 left starts from full')}
          >
            {t('Cylinder replaced')}
          </CButton>
        </div>
      </>
    )
  } else if (item.startsWith('bottle')) {
    const b = el[item]
    title = t('Fertilizer {{v0}}', { v0: b?.fertilizer ?? '' })
    body = b && (
      <>
        <Stat label={t('Left')}>{b.value != null ? t('{{round}} % of {{volumeL}} L', { round: Math.round(b.value), volumeL: b.volumeL }) : '-'}</Stat>
        <Stat label={t('Days left')}>{b.daysLeft != null ? Math.round(b.daysLeft) : '-'}</Stat>
        <div className="small text-body-secondary mt-3">{t('Refill the bottle - its level sensor sees the refill.')}</div>
      </>
    )
  }

  const wide = item === 'tests' || item === 'calibration' || calibrate
  return (
    <CModal visible alignment="center" size={wide ? 'lg' : undefined} onClose={close}>
      <CModalHeader>
        <CModalTitle>{title}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {error && <CAlert color="danger">{error}</CAlert>}
        {done && <CAlert color="success">{done}</CAlert>}
        {busy && <CSpinner size="sm" className="mb-2" />}
        {body ?? <div className="text-body-secondary">{t('Nothing to do here.')}</div>}
      </CModalBody>
    </CModal>
  )
}

export default MaintenancePopup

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
  tests: 'Manual water tests',
  calibration: 'Probe calibration',
  uvLamp: 'UV lamp replacement',
  bioFilter: 'Bio-filter cleaning',
  co2: 'CO2 storage',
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
        Replaced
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
  if (item === 'tests') {
    body = <ManualTests aquariumNodeId={live.aquarium.id} services={m.services} />
  } else if (item === 'calibration') {
    body = <ProbeCalibration aquariumNodeId={live.aquarium.id} services={m.services} onSaved={live.refresh} />
  } else if (item.startsWith('cartridge')) {
    const i = Number(item.slice('cartridge'.length)) - 1
    const c = cfg.cartridge.list[i]
    const e = el[item]
    title = `Water filter: ${c?.name || `Cartridge ${i + 1}`} cartridge`
    body = c && (
      <>
        <Stat label="Left">{e?.leftL != null ? `${Math.max(0, Math.round(e.leftL))} L of ${c.capacityL} L` : '-'}</Stat>
        <Stat label="Days left">{e?.daysLeft != null ? Math.round(e.daysLeft) : '-'}</Stat>
        <Replacement
          label="The new cartridge's resource"
          unit="L"
          initial={c.capacityL}
          busy={busy}
          onReplace={(capacityL) =>
            run(async () => {
              const list = cfg.cartridge.list.map((x, j) => (j === i ? { ...x, capacityL } : x))
              await api.setProcessConfig(control.id, { cartridge: { ...cfg.cartridge, list } })
              await sendAction(control.id, 'cartridgeReplaced', { index: i })
            }, 'Recorded - the counter starts again')
          }
        />
      </>
    )
  } else if (item === 'uvLamp') {
    body = (
      <>
        <Stat label="Lamp hours left">
          {m.uvLampHoursLeft != null ? `${Math.round(m.uvLampHoursLeft)} of ${cfg.uv.lampLifeHours} h` : '-'}
        </Stat>
        <Replacement
          label="The new lamp's life"
          unit="h"
          initial={cfg.uv.lampLifeHours}
          busy={busy}
          onReplace={(lampLifeHours) =>
            run(async () => {
              await api.setProcessConfig(control.id, { uv: { ...cfg.uv, lampLifeHours } })
              await sendAction(control.id, 'uvLampReplaced')
            }, 'Recorded - the lamp hours start again')
          }
        />
      </>
    )
  } else if (item === 'bioFilter') {
    body = (
      <>
        <Stat label="Clogging">{el.clogging?.value != null ? `${Math.round(el.clogging.value)} %` : '-'}</Stat>
        <Stat label="Last cleaned">{m.filterCleanedAt ? formatSmartDateTime(m.filterCleanedAt) : 'not recorded'}</Stat>
        <div className="d-flex justify-content-end gap-2 mt-3">
          <CButton
            color="primary"
            disabled={busy}
            onClick={() => run(() => sendAction(control.id, 'filterCleaned'), 'Cleaning recorded')}
            title="Record that the bio-filter has been cleaned"
          >
            Filter cleaned
          </CButton>
          <CButton color="secondary" variant="outline" disabled={busy} onClick={() => setCalibrate(!calibrate)}>
            {calibrate ? 'Hide the calibration' : 'Calibrate the flow curve (optional)'}
          </CButton>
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
        <Stat label="Cylinder pressure">{pressure?.value != null ? `${formatValue(pressure)} bar` : '-'}</Stat>
        <Stat label="Days left">{el.co2Days?.value != null ? Math.round(el.co2Days.value) : '-'}</Stat>
        {live.co2?.metrics?.storageKgLeft != null && <Stat label="CO2 left">{`${live.co2.metrics.storageKgLeft} kg`}</Stat>}
        <Stat label="Last refill">{live.co2?.metrics?.refillAt ? formatSmartDateTime(live.co2.metrics.refillAt) : 'not seen yet'}</Stat>
        <div className="small text-body-secondary mt-3">
          {live.co2?.metrics?.storageType === 'liquid'
            ? "Replace or refill the cylinder, then record it - a liquid cylinder's pressure barely changes, the CO2 left is counted again from full."
            : 'Refill or replace the cylinder. A refill - partial or full - is recognized by the pressure rising; or record it here.'}
        </div>
        <div className="d-flex justify-content-end mt-3">
          <CButton
            color="primary"
            disabled={busy || !live.co2}
            onClick={() => run(() => sendAction(live.co2.id, 'cylinderReplaced'), 'Cylinder replacement recorded')}
            title="Record a new or refilled cylinder - the CO2 left starts from full"
          >
            Cylinder replaced
          </CButton>
        </div>
      </>
    )
  } else if (item.startsWith('bottle')) {
    const b = el[item]
    title = `Fertilizer ${b?.fertilizer ?? ''}`
    body = b && (
      <>
        <Stat label="Left">{b.value != null ? `${Math.round(b.value)} % of ${b.volumeL} L` : '-'}</Stat>
        <Stat label="Days left">{b.daysLeft != null ? Math.round(b.daysLeft) : '-'}</Stat>
        <div className="small text-body-secondary mt-3">Refill the bottle - its level sensor sees the refill.</div>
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
        {body ?? <div className="text-body-secondary">Nothing to do here.</div>}
      </CModalBody>
    </CModal>
  )
}

export default MaintenancePopup

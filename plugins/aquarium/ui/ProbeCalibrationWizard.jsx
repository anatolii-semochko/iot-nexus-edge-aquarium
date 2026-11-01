import React, { useEffect, useRef, useState } from 'react'
import { CAlert, CBadge, CButton, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner } from '@coreui/react'
import { api, request } from 'src/api/client'
import { sendAction } from './fields'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium')

/**
 * Probe calibration wizard (AGENTS_TO_DO.md 2026-10-09, answer 19 / N3) -
 * pH, EC, NO3, NH4, DO. Guides a person through the reference solutions:
 * rinse -> into solution N -> wait for a stable reading -> record -> ...
 * -> the correction (offset, and slope with two points) is saved as the
 * probe's calibration (aquarium_calibrations, with every point in `data`).
 *
 * While it runs, the process owning the probe's node gets
 * `calibratingProbe {probe, until}`: it publishes no reading for that
 * probe and doesn't control on it (CO2 stays closed during a pH
 * calibration). For a SIMULATED node the wizard also puts the probe into
 * the solution in the model (simulation action `probeInSolution`): it
 * then reads the solution's value plus the probe's drift - the drift the
 * calibration corrects (in the model, saving it removes the drift).
 */

export const PROCEDURES = {
  ph: { label: 'pH', role: 'ph', unit: 'pH', points: [7.0, 4.01], tolerance: 0.02, decimals: 2 },
  ec: { label: t('Conductivity (EC)'), role: 'conductivity', unit: 'µS/cm', points: [1413], tolerance: 5, decimals: 0 },
  no3: { label: t('Nitrate NO3'), role: 'nitrate', unit: 'mg/L', points: [10, 100], tolerance: 0.6, decimals: 1 },
  nh4: { label: t('Ammonium NH4'), role: 'ammonium', unit: 'mg/L', points: [1, 10], tolerance: 0.02, decimals: 3 },
  do: { label: t('Dissolved O2'), role: 'do-saturation', unit: '%', points: [100], tolerance: 1, decimals: 1, air: true },
}
const STABLE_READINGS = 5
const POLL_MS = 2000
const SESSION_MS = 30 * 60_000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// The probe's device, the process owning its node, and the aquarium's
// simulation process when that node is simulated - all by id.
const findProbe = async (aquariumNodeId, role) => {
  const nodes = await api.listNodes()
  const members = nodes.filter((n) => n.id === aquariumNodeId || n.parent_id === aquariumNodeId)
  for (const n of members) {
    const full = await request(`/nodes/${n.id}`)
    const device = (full.devices ?? []).find((d) => d.capabilities?.role === role)
    if (!device) continue
    const processes = await api.listProcesses()
    const owner = processes.find((p) => p.node_id === n.id && p.kind.startsWith('aquarium-'))
    const sim = n.simulated ? processes.find((p) => p.kind === 'aquarium-simulation' && p.node_id === aquariumNodeId) : null
    return { device, owner, sim }
  }
  return null
}

const ProbeCalibrationWizard = ({ aquariumNodeId, probe, onClose, onSaved }) => {
  const proc = PROCEDURES[probe]
  const [ctx, setCtx] = useState(null)
  const [step, setStep] = useState(-1) // -1 intro, 0..n-1 points, n summary
  const [inSolution, setInSolution] = useState(false)
  const [readings, setReadings] = useState([])
  const [recorded, setRecorded] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const cleanup = useRef(async () => {})

  useEffect(() => {
    findProbe(aquariumNodeId, proc.role)
      .then((found) => (found ? setCtx(found) : setError(t('This probe is not installed in the aquarium'))))
      .catch((err) => setError(err.message))
  }, [aquariumNodeId, proc.role])

  // live readings while the probe is in a solution
  useEffect(() => {
    if (!inSolution || !ctx) return undefined
    let stop = false
    ;(async () => {
      while (!stop) {
        try {
          const v = Number((await api.getDevice(ctx.device.id)).value)
          if (Number.isFinite(v)) setReadings((r) => [...r.slice(-(STABLE_READINGS - 1)), v])
        } catch {
          // keep polling
        }
        await sleep(POLL_MS)
      }
    })()
    return () => {
      stop = true
    }
  }, [inSolution, ctx])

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
  const setSession = (until) => api.setProcessConfig(ctx.owner.id, { calibratingProbe: { probe, until } })
  const toSolution = (value) => (ctx.sim ? sendAction(ctx.sim.id, 'probeInSolution', { probe, value }) : Promise.resolve())
  cleanup.current = async () => {
    if (!ctx) return
    await toSolution(null)
    if (ctx.owner) await setSession(0)
  }

  const begin = () =>
    run(async () => {
      if (ctx.owner) await setSession(Date.now() + SESSION_MS)
      setStep(0)
    })
  const intoSolution = () =>
    run(async () => {
      setReadings([])
      await toSolution(proc.points[step])
      setInSolution(true)
    })
  const record = () => {
    const value = readings.reduce((a, b) => a + b, 0) / readings.length
    setRecorded([...recorded, { reference: proc.points[step], reading: Number(value.toFixed(proc.decimals + 1)) }])
    setInSolution(false)
    setReadings([])
    setStep(step + 1)
  }
  const correction = (() => {
    if (recorded.length === 0) return null
    if (recorded.length === 1) return { slope: 1, offset: recorded[0].reference - recorded[0].reading }
    const [a, b] = recorded
    const slope = (b.reference - a.reference) / (b.reading - a.reading)
    return { slope, offset: a.reference - slope * a.reading }
  })()
  const save = () =>
    run(async () => {
      await request('/aquarium-calibrations', {
        method: 'POST',
        body: JSON.stringify({ aquariumNodeId, probe, deviceId: ctx.device.id, data: { points: recorded, ...correction } }),
      })
      await cleanup.current()
      onSaved?.()
      onClose()
    })
  const cancel = () => run(async () => {
    await cleanup.current()
    onClose()
  })

  const stable =
    readings.length >= STABLE_READINGS && Math.max(...readings) - Math.min(...readings) <= proc.tolerance
  const last = readings[readings.length - 1]
  const n = proc.points.length

  return (
    <CModal visible onClose={cancel} backdrop="static">
      <CModalHeader>
        <CModalTitle>{t('Calibrate:')} {proc.label}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {error && <CAlert color="danger">{error}</CAlert>}
        {!ctx && !error && <CSpinner size="sm" />}
        {ctx && step === -1 && (
          <>
            <p>
              {n} {t('reference point')}{n > 1 ? 's' : ''}: {proc.points.map((p) => `${p} ${proc.unit}`).join(', ')}{t('. While calibrating, the process ignores this probe')}{probe === 'ph' ? ` ${t('and keeps CO2 closed')}` : ''}.
            </p>
            <p className="mb-0">{t('Take the probe out of the aquarium and rinse it with distilled water.')}</p>
            {ctx.sim && <div className="small text-body-secondary mt-2">{t('Simulated node: the wizard also moves the probe in the model.')}</div>}
          </>
        )}
        {ctx && step >= 0 && step < n && (
          <>
            <div className="mb-2">
              <CBadge color="secondary">
                {t('Point')} {step + 1} {t('of')} {n}
              </CBadge>
            </div>
            <p>
              {proc.air
                ? t('Hold the probe in moist air (100 % saturation) - or in air-saturated water.')
                : t('Put the probe into the {{step}} {{unit}} solution.', { step: proc.points[step], unit: proc.unit })}{' '}
              {t('Wait until the reading is stable.')}
            </p>
            {inSolution && (
              <div className="text-center my-3">
                <div className="fs-2 fw-semibold">{last !== undefined ? last.toFixed(proc.decimals) : '...'}</div>
                <CBadge color={stable ? 'success' : 'warning'}>{stable ? t('stable') : t('settling')}</CBadge>
              </div>
            )}
          </>
        )}
        {ctx && step === n && correction && (
          <>
            <p>{t('Recorded:')}</p>
            <ul>
              {recorded.map((r) => (
                <li key={r.reference}>
                  {r.reference} {proc.unit}{t(': probe read')} {r.reading}
                </li>
              ))}
            </ul>
            <p className="mb-0">
              {t('Correction: offset')} {correction.offset.toFixed(proc.decimals + 1)}
              {recorded.length > 1 && t(', slope {{toFixed}}', { toFixed: correction.slope.toFixed(3) })}{t('. Rinse the probe and put it back into the aquarium.')}
            </p>
          </>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" disabled={busy} onClick={cancel}>
          {t('Cancel')}
        </CButton>
        {ctx && step === -1 && (
          <CButton color="primary" disabled={busy} onClick={begin}>
            {t('Begin')}
          </CButton>
        )}
        {ctx && step >= 0 && step < n && !inSolution && (
          <CButton color="primary" disabled={busy} onClick={intoSolution}>
            {t('The probe is in the solution')}
          </CButton>
        )}
        {ctx && step >= 0 && step < n && inSolution && (
          <CButton color="primary" disabled={!stable} onClick={record}>
            {t('Record')}
          </CButton>
        )}
        {ctx && step === n && (
          <CButton color="success" disabled={busy} onClick={save}>
            {t('Save calibration')}
          </CButton>
        )}
      </CModalFooter>
    </CModal>
  )
}

export default ProbeCalibrationWizard

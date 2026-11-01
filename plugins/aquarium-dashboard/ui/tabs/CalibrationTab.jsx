import React, { useEffect, useRef, useState } from 'react'
import { CAlert, CButton, CCard, CCardBody, CFormInput, CProgress } from '@coreui/react'
import { api, request } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import AuthorAvatar, { authorOf } from '../../../aquarium/ui/AuthorAvatar'
import { roleRegistered } from '../../../aquarium/gauges.ts'
import { optionalFiltersOf, optionalPackName, withControlDefaults } from '../../../aquarium/controlConfig.ts'
import { BottleLevelCalibration, PumpCalibration, useDosingCalibration } from '../../../aquarium/ui/DosingPanel'
import { sendAction } from '../../../aquarium/ui/fields'
import ProbeCalibrationWizard, { PROCEDURES } from '../../../aquarium/ui/ProbeCalibrationWizard'
import { CALIBRATION_INFO } from '../../../aquarium/ui/TestsAndCalibrationCard'
import { DEVICE_ICONS } from '../deviceIcons'
import NestedDialog from '../NestedDialog'
import { Field, Unit } from './formParts'
import { STATE_COLORS, ZONE_COLORS } from '../panelTheme'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Service -> Calibration (AGENTS_TO_DO.md 2026-10-12): a card per
// calibration the aquarium has - like the Devices cards - each starting
// its procedure in a popup: the probes (the step-by-step wizard,
// ProbeCalibrationWizard), the circulation's flow curve (the control
// process's sweep), the fertilizer bottles' level sensors and the dosing
// pumps (the dosing process's wizards, DosingPanel). Only what the
// aquarium's nodes register; a card shows its last calibration and
// whether it is due.

const PROBE_ICONS = { ph: 'ph', ec: 'ec', no3: 'no3', nh4: 'nh4', do: 'o2' }
const PROBE_LABELS = { ph: 'pH', ec: 'EC', no3: 'NO3', nh4: 'NH4', do: 'DO' }

const STATUS = {
  never: { label: t('Never calibrated'), color: ZONE_COLORS.red },
  due: { label: t('Due'), color: '#b07d00' },
  partly: { label: t('Partly calibrated'), color: '#b07d00' },
  ok: { label: t('Calibrated'), color: STATE_COLORS.active },
  running: { label: t('In progress'), color: 'var(--cui-primary)' },
}

// `info` - what the calibration is and how it goes (the card's tooltip)
const CalibrationCard = ({ icon, name, note, info, status, last, author, onCalibrate }) => {
  const Icon = DEVICE_ICONS[icon]
  const s = STATUS[status]
  return (
    <CCard className="shadow-sm h-100" title={info}>
      <CCardBody className="d-flex flex-column align-items-center text-center gap-2 p-3">
        <div style={{ width: '3.5rem', height: '3.5rem', color: s.color }}>
          <Icon />
        </div>
        <div className="fw-semibold fs-5 lh-sm">{name}</div>
        <div className="small text-body-secondary lh-sm">{note}</div>
        <div className="small fw-semibold" style={{ color: s.color }}>
          {s.label}
        </div>
        <div className="small text-body-secondary d-flex align-items-center gap-2" style={{ minHeight: '1.75rem' }}>
          {author && <AuthorAvatar user={author} />}
          {last ? formatSmartDateTime(last) : status === 'never' ? t('Never') : ''}
        </div>
        <CButton color="primary" variant="outline" className="mt-auto" onClick={onCalibrate} title={t('Calibrate - {{name}}', { name })}>
          {status === 'running' ? t('Open') : t('Calibrate')}
        </CButton>
      </CCardBody>
    </CCard>
  )
}

// The circulation flow curve: a pump sweep 0..100 % on one water path.
// With optional filters - two stages (AGENTS_TO_DO.md 2026-10-13/15): the
// bio-filter alone (the optional ones bypassed), then with the optional
// pack in line (all of them together) - each path its own curve. The path is switched by hand:
// a stage asks to switch it and to confirm (the control config's
// `optionalFilter.inLine`). The sweep's length and lag are set here.
// A round starts at the bio-filter's last recorded cleaning (else at the
// popup's opening, or at "Calibrate again"): a stage is done when its
// curve is newer - so closing the popup between the stages loses nothing.
export const FlowCalibration = ({ live }) => {
  const m = live.control?.metrics ?? {}
  const cfg = withControlDefaults(live.control?.config ?? {})
  const [opened] = useState(() => Date.now())
  const [again, setAgain] = useState(null)
  const since = again ?? m.filterCleanedAt ?? opened
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // the optional filters - one pack, one curve with all of them in line
  const optional = optionalFiltersOf(cfg.filters).length > 0
  const filterName = optionalPackName(cfg.filters)
  const run = (work) => async () => {
    setBusy(true)
    setError(null)
    try {
      await work()
      live.refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const setInLine = (inLine) => () => api.setProcessConfig(live.control.id, { optionalFilter: { ...cfg.optionalFilter, inLine } })
  const setPump = (changes) => api.setProcessConfig(live.control.id, { pump: { ...cfg.pump, ...changes } }).then(live.refresh)
  const stages = [
    { key: 'clean', title: optional ? t('Bio-filter only') : t('Flow curve'), inLine: false },
    ...(optional && cfg.optionalFilter.present ? [{ key: 'optional', title: t('With {{filterName}}', { filterName }), inLine: true }] : []),
  ].map((st) => ({ ...st, at: m.curves?.[st.key] ?? null, done: Number(m.curves?.[st.key] ?? 0) >= since }))
  const current = stages.find((st) => !st.done) ?? null
  const pathRight = current && Boolean(m.optionalFilterInLine) === current.inLine

  return (
    <div className="d-flex flex-column gap-3">
      {error && <CAlert color="danger">{error}</CAlert>}
      <div className="small">
        {t('The pump stops until the flow settles, then sweeps 0 to 100 % and stores the flow at every percent - the reference for the flow control and the bio-filter clogging. Run it with clean filters.')}
      </div>
      <div className="d-flex flex-wrap gap-3">
        <Field label={t('Sweep length')}>
          <Unit unit="min">
            <CFormInput
              type="number"
              min={1}
              defaultValue={cfg.pump.calibrationMinutes}
              disabled={busy || Boolean(m.calibration)}
              onBlur={(e) =>
                Number(e.target.value) > 0 &&
                Number(e.target.value) !== cfg.pump.calibrationMinutes &&
                setPump({ calibrationMinutes: Number(e.target.value) })
              }
              aria-label={t('Sweep length, min')}
              style={{ maxWidth: '6rem' }}
            />
          </Unit>
        </Field>
        <Field label={t('Flow meter lag')}>
          <Unit unit="s">
            <CFormInput
              type="number"
              min={0}
              defaultValue={cfg.pump.calibrationLagSeconds}
              disabled={busy || Boolean(m.calibration)}
              onBlur={(e) =>
                Number(e.target.value) >= 0 &&
                Number(e.target.value) !== cfg.pump.calibrationLagSeconds &&
                setPump({ calibrationLagSeconds: Number(e.target.value) })
              }
              aria-label={t('Flow meter lag, s')}
              style={{ maxWidth: '6rem' }}
            />
          </Unit>
        </Field>
      </div>
      <ol className="mb-0 ps-3 d-flex flex-column gap-2">
        {stages.map((st) => (
          <li key={st.key} className={st === current ? 'fw-semibold' : st.done ? 'text-success' : 'text-body-secondary'}>
            {st.title}
            {optional && (st.inLine ? t(' - {{filterName}} in line', { filterName }) : t(' - {{filterName}} bypassed', { filterName }))}
            <span className="small fw-normal text-body-secondary"> {t('(last:')} {st.at ? formatSmartDateTime(st.at) : t('never')})</span>
            {st.done && t('- done')}
          </li>
        ))}
      </ol>
      {m.calibration ? (
        <>
          <div className="small">{m.calibration.phase === 'settle' ? t('Stopping the pump...') : t('Sweeping 0-100 %')}</div>
          <CProgress value={Math.round((m.calibration.progress ?? 0) * 100)} />
          <div className="d-flex justify-content-end">
            <CButton
              color="secondary"
              variant="outline"
              disabled={busy}
              onClick={run(() => sendAction(live.control.id, 'cancelCalibration'))}
            >
              {t('Cancel calibration')}
            </CButton>
          </div>
        </>
      ) : !current ? (
        <div className="d-flex align-items-center justify-content-end gap-3">
          <span className="small text-success fw-semibold">{t('Calibrated.')}</span>
          <CButton color="secondary" variant="outline" disabled={busy} onClick={() => setAgain(Date.now())}>
            {t('Calibrate again')}
          </CButton>
        </div>
      ) : !pathRight ? (
        <div className="d-flex align-items-center justify-content-end gap-3">
          <span className="small">{current.inLine ? t('Put {{filterName}} in line', { filterName }) : t('Bypass {{filterName}}', { filterName })} {t('- then confirm.')}</span>
          <CButton color="primary" disabled={busy} onClick={run(setInLine(current.inLine))}>
            {current.inLine ? t('It is in line') : t('It is bypassed')}
          </CButton>
        </div>
      ) : (
        <div className="d-flex justify-content-end">
          <CButton color="primary" disabled={busy} onClick={run(() => sendAction(live.control.id, 'calibrateFlow'))}>
            {t('Start:')} {current.title.toLowerCase()}
          </CButton>
        </div>
      )}
    </div>
  )
}

// The dosing wizards - their own hook per open popup.
const DosingCalibration = ({ process, kind }) => {
  const cal = useDosingCalibration(process)
  return (
    <div>
      {cal.error && <CAlert color="danger">{cal.error}</CAlert>}
      {kind === 'levels' ? <BottleLevelCalibration cal={cal} title={false} /> : <PumpCalibration cal={cal} title={false} />}
    </div>
  )
}

/** Whether the aquarium has anything to calibrate: a probe, the flow loop, dosing (the Service popup shows the tab only then). */
export const hasCalibration = (live) =>
  (live.control?.metrics?.services?.probes ?? []).length > 0 ||
  (Boolean(live.control) && roleRegistered(live.snap, 'circulation-flow') && roleRegistered(live.snap, 'circulation-pump')) ||
  (Boolean(live.dosing) && Boolean(live.snap.dosing))

// `live` - useAquariumLive's result (a real aquarium only).
const CalibrationTab = ({ live }) => {
  const root = useRef(null)
  const [open, setOpen] = useState(null) // the card whose popup is open
  const [latest, setLatest] = useState([])
  const [reload, setReload] = useState(0)
  useEffect(() => {
    request(`/aquarium-calibrations/latest?aquariumNodeId=${live.aquarium.id}`)
      .then(setLatest)
      .catch(() => setLatest([]))
  }, [live.aquarium.id, reload])

  const snap = live.snap
  const registered = (role) => roleRegistered(snap, role)
  const services = live.control?.metrics?.services
  const probes = Object.keys(PROCEDURES).filter((p) => (services?.probes ?? []).includes(p))
  const calDue = new Set(services?.calibrationDue ?? [])
  const m = live.control?.metrics ?? {}
  const dosingM = live.dosing?.metrics ?? {}
  const inUse = (dosingM.channels ?? []).filter((c) => c.enabled !== false)
  // the latest pump calibration of the channels in use
  const pumpsAt = Math.max(0, ...inUse.map((c) => Number(c.pumpCalibratedAt) || 0)) || null
  const all = (key) => (inUse.length > 0 && inUse.every((c) => c[key]) ? 'ok' : inUse.some((c) => c[key]) ? 'partly' : 'never')

  const cards = [
    ...probes.map((p) => {
      const last = latest.find((c) => c.probe === p)
      return {
        key: p,
        icon: PROBE_ICONS[p],
        name: PROCEDURES[p].label,
        note: t('Probe'),
        info: CALIBRATION_INFO[p],
        status: !last ? 'never' : calDue.has(PROBE_LABELS[p]) ? 'due' : 'ok',
        last: last?.calibrated_at,
        author: last ? authorOf(last) : null,
      }
    }),
    ...(live.control && registered('circulation-flow') && registered('circulation-pump')
      ? [
          {
            key: 'flow',
            icon: 'flowMeter',
            name: t('Flow curve'),
            note: t('Circulation pump and flow meter'),
            status: m.calibration ? 'running' : (m.optionalFilterInLine ? m.curves?.optional : m.curves?.clean) ? 'ok' : 'never',
            last: m.optionalFilterInLine ? m.curves?.optional : m.curves?.clean,
          },
        ]
      : []),
    ...(live.dosing && snap.dosing
      ? [
          {
            key: 'levels',
            icon: 'bottle',
            name: t('Bottle levels'),
            note: t('Fertilizer level sensors'),
            status: dosingM.levelCal ? 'running' : all('levelCalibrated'),
          },
          {
            key: 'pumps',
            icon: 'dosingPump',
            name: t('Dosing pumps'),
            note: t('Fertilizer pump rates'),
            status: dosingM.pumpCal ? 'running' : all('pumpCalibratedAt'),
            last: pumpsAt,
          },
        ]
      : []),
  ]
  if (cards.length === 0) return <CAlert color="info">{t('This aquarium has nothing to calibrate.')}</CAlert>
  const container = root.current?.closest('.modal') ?? null
  const openCard = cards.find((c) => c.key === open)
  const close = () => setOpen(null)

  return (
    <div ref={root}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(13rem, 1fr))', gap: '0.75rem' }}>
        {cards.map((c) => (
          <CalibrationCard key={c.key} {...c} onCalibrate={() => setOpen(c.key)} />
        ))}
      </div>
      {openCard && PROCEDURES[openCard.key] && (
        <ProbeCalibrationWizard
          aquariumNodeId={live.aquarium.id}
          probe={openCard.key}
          onClose={close}
          onSaved={() => {
            setReload((r) => r + 1)
            live.refresh()
          }}
        />
      )}
      {openCard && !PROCEDURES[openCard.key] && (
        <NestedDialog
          container={container}
          title={t('Calibration - {{name}}', { name: openCard.name })}
          onClose={close}
          width="40rem"
          footer={
            <CButton color="secondary" variant="outline" onClick={close}>
              {t('Close')}
            </CButton>
          }
        >
          {openCard.key === 'flow' && <FlowCalibration live={live} />}
          {(openCard.key === 'levels' || openCard.key === 'pumps') && <DosingCalibration process={live.dosing} kind={openCard.key} />}
        </NestedDialog>
      )}
    </div>
  )
}

export default CalibrationTab

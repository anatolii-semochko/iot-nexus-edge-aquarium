import React, { useEffect, useState } from 'react'
import { CAlert, CButton, CCard, CCardBody, CFormSelect, CFormSwitch } from '@coreui/react'
import { request } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import { roleMissing } from '../../../aquarium/gauges.ts'
import { DEVICE_ICONS } from '../deviceIcons'
import { STATE_COLORS, ZONE_COLORS } from '../panelTheme'
import { configsOf, SERVICE_NAMES, servicesView } from '../serviceModel'
import { IdleIcon, LockIcon, MaintenanceIcon } from '../serviceIcons'
import { useConfigEdits } from './useConfigEdits'
import { messageText, packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-dashboard')

// Service -> Control (AGENTS_TO_DO.md 2026-10-12): the aquarium's services
// as cards in a grid, like Service -> Devices - filtration, heating,
// aeration, the water exchange, UV always; CO2, plant nutrition and the
// light when their module is attached. Each card (images/servicecard.png):
// the service's icon and its status (OK / Warning / Error - or its live
// value in their colors; filled while its device runs), the name, a large
// OK or what is wrong, ON/OFF, AUTO (aeration and CO2, with their
// sensor). The schedules are in Service -> Settings (2026-10-14), the
// message levels there too, the parent services in System. First - the
// Maintenance card: the services' normal state, a maintenance period with
// a countdown, Stop / Restore. Every write goes through useConfigEdits
// (one after another, an edit shows at once).
//
// UI first: ON/OFF and the maintenance period are saved in the control
// config (`services`, `maintenance`) - the processes follow them in the
// logic step; AUTO is the modules' own mode and works already.

const SUCCESS = STATE_COLORS.active
const TONES = {
  ok: { color: SUCCESS, background: 'transparent', borderColor: SUCCESS },
  running: { color: '#fff', background: SUCCESS, borderColor: SUCCESS },
  warning: { color: '#3b2a00', background: ZONE_COLORS.yellow, borderColor: ZONE_COLORS.yellow },
  error: { color: '#fff', background: ZONE_COLORS.red, borderColor: ZONE_COLORS.red },
  muted: { color: 'var(--cui-secondary-color)', background: 'transparent', borderColor: 'var(--cui-border-color)' },
}

// The status badge: tone, text and why (its title).
function statusOf(s) {
  const reasons = (list) => list.map((m) => messageText(m)).join('\n')
  if (!s.installed) return { tone: 'muted', text: tr('Not installed'), title: tr('Its device is not on the aquarium') }
  if (s.deviceOff) return { tone: 'muted', text: tr('Device off'), title: tr('Its device is switched off in Service -> Devices') }
  if (s.inCycle) return { tone: 'error', text: tr('Error'), title: tr('Its parent services form a loop - fix them in System -> Parents') }
  if (!s.config.enabled) return { tone: 'muted', text: 'OFF', title: tr('Switched off') }
  if (s.lockedBy) return { tone: 'muted', text: tr('Locked'), title: tr('{{v0}} is switched off', { v0: SERVICE_NAMES[s.lockedBy] }) }
  if (s.errors.length > 0) return { tone: 'error', text: s.value ?? tr('Error'), title: reasons(s.errors) }
  const gapText = s.gaps.map((g) => tr('{{v0}} doesn\'t run {{on}}-{{off}}', { v0: SERVICE_NAMES[g.parent], on: g.on, off: g.off }))
  if (s.warnings.length > 0 || gapText.length > 0)
    return { tone: 'warning', text: s.value ?? tr('Warning'), title: [reasons(s.warnings), ...gapText].filter(Boolean).join('\n') }
  return { tone: s.running ? 'running' : 'ok', text: s.value ?? 'OK', title: s.running ? tr('Running') : tr('OK - idle now') }
}

// A fixed width - the longest value ("45.5 / 45.5 L", "Not installed")
// fits, so a changing value never moves the card's blocks.
const BADGE_WIDTH = '7.75rem'
const Badge = ({ status }) => (
  <span
    className="rounded-pill fw-semibold text-nowrap small text-center text-truncate flex-shrink-0"
    title={status.title}
    style={{
      ...TONES[status.tone],
      borderWidth: 1.5,
      borderStyle: 'solid',
      padding: '0.2rem 0.5rem',
      width: BADGE_WIDTH,
      fontVariantNumeric: 'tabular-nums',
    }}
  >
    {status.text}
  </span>
)

// One layout for every card (AQUARIUM V11 / V12.png, 2026-10-15): the
// icon and the status, the name, the main block - all of one height, the
// Maintenance card's -, the divider on one line, the switches / buttons
// under it. The main block: a large OK, or what is wrong in a smaller,
// unstretched text; Maintenance - its note and the period's row.
const CSS = `
  .aq-service-card { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 0.6rem; padding: 1rem; }
  .aq-service-name { width: 100%; font-size: 1.45rem; font-weight: 600; line-height: 2rem; height: 2rem; margin: 0.4rem 0 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .aq-service-main { width: 100%; height: 7rem; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.6rem; }
  .aq-service-line { width: 100%; display: flex; align-items: center; justify-content: center; gap: 0.4rem; font-weight: 600; }
  .aq-service-line.is-ok { font-size: 4.2rem; line-height: 1; font-weight: 700; letter-spacing: 0.06em; }
  .aq-service-line.is-clock { font-size: 2.6rem; line-height: 1; font-weight: 700; }
  .aq-service-divider { width: 100%; border-top: 1px solid var(--cui-border-color-translucent); }
  .aq-service-line .aq-service-message {
    font-size: 1.1rem; line-height: 1.3; overflow: hidden;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3;
  }
  .aq-service-line .aq-service-note { font-size: 0.85rem; line-height: 1.25; font-weight: 500; }
  .aq-service-row { height: 2.25rem; display: flex; align-items: center; justify-content: center; }
  .aq-service-switch { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0; padding-left: 0; min-height: 0; }
  .aq-service-switch .form-check-input { width: 2.6em; height: 1.35em; margin: 0; float: none; }
  .aq-service-switch .form-check-label { font-weight: 600; letter-spacing: 0.04em; }
`

// The service icon's color - its line's tone: switched on and fine -
// green, a warning - yellow, an error - red; off / locked / absent - grey.
const ICON_COLORS = { ok: STATE_COLORS.active, warning: ZONE_COLORS.yellow, error: STATE_COLORS.error, muted: STATE_COLORS.absent }

// The line under the name - a large green "OK", or what is wrong / holds
// the service in a smaller text (up to three lines, cut, the full text in
// its title) - in the fixed-height main block, so it never resizes the card.
function lineOf(s) {
  const first = (list) => ({ text: messageText(list[0]), title: list.map((m) => messageText(m)).join('\n') })
  if (!s.installed) return { text: tr('No device'), tone: 'muted' }
  if (s.deviceOff) return { text: tr('Device switched off'), tone: 'muted' }
  if (s.inCycle) return { text: tr('Parent services loop'), tone: 'error' }
  if (!s.config.enabled) return { text: tr('Switched off'), tone: 'muted' }
  if (s.lockedBy) return { text: tr('{{v0}} is switched off', { v0: SERVICE_NAMES[s.lockedBy] }), tone: 'muted', Icon: LockIcon }
  if (s.errors.length > 0) return { ...first(s.errors), tone: 'error' }
  // waiting for a parent is normal operation - the icon stays green
  if (s.idleBecause.length > 0) return { text: s.idleBecause.join(', '), tone: 'ok', Icon: IdleIcon }
  if (s.gate?.why === 'schedule') return { text: tr('Outside its schedule'), tone: 'ok', Icon: IdleIcon }
  if (s.warnings.length > 0) return { ...first(s.warnings), tone: 'warning' }
  if (s.gaps.length > 0) return { text: tr('{{v0}} doesn\'t run {{on}}-{{off}}', { v0: SERVICE_NAMES[s.gaps[0].parent], on: s.gaps[0].on, off: s.gaps[0].off }), tone: 'warning' }
  return { text: 'OK', tone: 'ok' }
}
const LINE_COLORS = {
  ok: STATE_COLORS.active,
  muted: 'var(--cui-secondary-color)',
  warning: '#b07d00',
  error: ZONE_COLORS.red,
}

// AQUARIUM V8: icon + status, the name, the status line, the switches.
// Every row has a fixed size, so a changing
// value or message never moves anything; only what the service has is
// shown (AUTO with its sensor; no switches without a device) -
// its row keeps its place empty.
const ServiceCard = ({ s, auto, onToggle, onAuto }) => {
  const Icon = DEVICE_ICONS[s.icon]
  const status = statusOf(s)
  const line = lineOf(s)
  const usable = s.installed && !s.deviceOff
  return (
    <CCard className="shadow-sm h-100">
      <CCardBody className="aq-service-card">
        <div className="d-flex align-items-center justify-content-center gap-3">
          <div className="flex-shrink-0" style={{ width: '3.5rem', height: '3.5rem', color: ICON_COLORS[line.tone] }}>
            <Icon />
          </div>
          <Badge status={status} />
        </div>
        <div className={`aq-service-name${usable ? '' : ' text-body-secondary'}`} title={s.name}>
          {s.name}
        </div>
        <div className="aq-service-main">
          {line.text === 'OK' && !line.Icon ? (
            <div className="aq-service-line is-ok" style={{ color: LINE_COLORS.ok }} title={tr('Switched on, no warnings or errors')}>
              OK
            </div>
          ) : (
            <div
              className="aq-service-line"
              style={{ color: line.tone === 'ok' ? 'var(--cui-secondary-color)' : LINE_COLORS[line.tone] }}
              title={line.title ?? line.text}
            >
              {line.Icon && (
                <span className="flex-shrink-0" style={{ width: '1.2rem', height: '1.2rem' }}>
                  <line.Icon />
                </span>
              )}
              <span className="aq-service-message">{line.text}</span>
            </div>
          )}
        </div>
        <div className="aq-service-divider" />
        <div className="aq-service-row gap-4">
          {usable && (
            <CFormSwitch
              className="aq-service-switch"
              label="ON"
              checked={s.config.enabled}
              onChange={onToggle}
              title={s.config.enabled ? tr('Switch {{name}} off (e.g. while serviced)', { name: s.name }) : tr('Switch {{name}} on', { name: s.name })}
            />
          )}
          {usable && auto && (
            <CFormSwitch className="aq-service-switch" label="AUTO" checked={auto.on} onChange={onAuto} title={auto.title} />
          )}
        </div>
      </CCardBody>
    </CCard>
  )
}

// Maintenance periods to choose from, minutes.
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240]

const clock = (ms) => {
  const t = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(t / 3600)
  const mm = String(Math.floor((t % 3600) / 60)).padStart(2, '0')
  const ss = String(t % 60).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

// The state as Maintenance saves and restores it: ON/OFF of each service
// present, AUTO of aeration and CO2 (their modes), and the devices switched
// off in Service -> Devices (2026-10-16: one place for the whole normal
// state - a device left off after the work counts as "not normal").
const currentState = (view, cfg, live) => ({
  services: Object.fromEntries(view.filter((s) => s.installed).map((s) => [s.id, s.config.enabled])),
  aerationMode: cfg.control.aeration.mode,
  co2Mode: live.co2 ? cfg.co2.mode : null,
  disabledRoles: [...(live.control?.config?.disabledRoles ?? [])].sort(),
})
const sameRoles = (a, b) => a.length === b.length && a.every((r, i) => r === b[i])

// The Maintenance card (AGENTS_TO_DO.md 2026-10-14): save the normal state
// of the services; Start a period of the chosen length - a countdown;
// switch services off by hand meanwhile; Stop sets the normal state back
// (out of a period - Restore). Restoring at the end of the countdown by
// itself is the control process's job (the logic step) - until then an
// ended period shows "Overdue".
const MaintenanceCard = ({ m, current, onSaveNormal, onDuration, onStart, onRestore }) => {
  const [now, setNow] = useState(() => Date.now())
  const endsAt = m.endsAt ? Date.parse(m.endsAt) : null
  const inPeriod = endsAt !== null
  useEffect(() => {
    if (!inPeriod) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [inPeriod])
  const left = inPeriod ? endsAt - now : 0
  const overdue = inPeriod && left <= 0
  // what the saved normal state says - a service added later (a new
  // filter) isn't part of it, so it doesn't make the state "not normal"
  const differs =
    m.normal &&
    (Object.entries(m.normal.services ?? {}).some(([id, on]) => id in current.services && current.services[id] !== on) ||
      m.normal.aerationMode !== current.aerationMode ||
      (m.normal.co2Mode ?? null) !== (current.co2Mode ?? null) ||
      // a normal state saved before the devices were part of it - not compared
      (Array.isArray(m.normal.disabledRoles) && !sameRoles([...m.normal.disabledRoles].sort(), current.disabledRoles)))
  const status = !inPeriod
    ? m.normal
      ? differs
        ? { tone: 'warning', text: tr('Not normal'), title: tr('Some services differ from the saved normal state - Restore sets it back') }
        : { tone: 'ok', text: tr('Normal'), title: tr('The services are in their normal state') }
      : { tone: 'muted', text: tr('Not saved'), title: tr('Save the normal state of the services first') }
    : overdue
      ? { tone: 'error', text: tr('Overdue'), title: tr('The period has ended - Stop sets the normal state back') }
      : {
          tone: 'warning',
          text: tr('In progress'),
          title: tr('Until {{toLocaleTimeString}}', { toLocaleTimeString: new Date(endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) }),
        }
  return (
    <CCard className="shadow-sm h-100">
      <CCardBody className="aq-service-card">
        <div className="d-flex align-items-center justify-content-center gap-3">
          <div className="flex-shrink-0" style={{ width: '3.5rem', height: '3.5rem', color: ICON_COLORS[status.tone] }}>
            <MaintenanceIcon />
          </div>
          <Badge status={status} />
        </div>
        <div className="aq-service-name" title={tr('Maintenance')}>
          {tr('Maintenance')}
        </div>
        <div className="aq-service-main">
          {inPeriod ? (
            <div
              className="aq-service-line is-clock"
              style={{ color: overdue ? ZONE_COLORS.red : '#b07d00', fontVariantNumeric: 'tabular-nums' }}
              title={status.title}
            >
              {clock(left)}
            </div>
          ) : (
            <div className="aq-service-line" style={{ color: 'var(--cui-secondary-color)' }}>
              <span className="aq-service-note">
                {m.normal ? tr('Normal state saved {{formatSmartDateTime}}', { formatSmartDateTime: formatSmartDateTime(m.normalSavedAt) }) : tr('Save the normal state of the services first')}
              </span>
            </div>
          )}
          <div className="aq-service-row gap-2">
            {inPeriod ? (
              <span className="small text-body-secondary">{tr('Switch off what the work needs')}</span>
            ) : (
              <>
                <CFormSelect
                  size="sm"
                  value={m.durationMin}
                  onChange={(e) => onDuration(Number(e.target.value))}
                  aria-label={tr('Maintenance period')}
                  style={{ width: '6.5rem' }}
                >
                  {[...new Set([...DURATIONS, m.durationMin])]
                    .sort((a, b) => a - b)
                    .map((d) => (
                      <option key={d} value={d}>
                        {d < 60 ? `${d} min` : `${d / 60} h`}
                      </option>
                    ))}
                </CFormSelect>
                <CButton size="sm" color="warning" disabled={!m.normal} onClick={onStart} title={tr('Start the maintenance period')}>
                  {tr('Start')}
                </CButton>
              </>
            )}
          </div>
        </div>
        <div className="aq-service-divider" />
        <div className="aq-service-row gap-2">
          <CButton
            size="sm"
            color="secondary"
            variant="outline"
            disabled={inPeriod}
            onClick={onSaveNormal}
            title={tr('Save the services\' ON/OFF and AUTO now as their normal state')}
          >
            {tr('Save state')}
          </CButton>
          <CButton
            size="sm"
            color={inPeriod ? 'danger' : 'primary'}
            variant={inPeriod ? undefined : 'outline'}
            disabled={!m.normal || (!inPeriod && !differs)}
            onClick={onRestore}
            title={inPeriod ? tr('End the maintenance - the normal state back') : tr('Set the normal state back')}
          >
            {inPeriod ? tr('Stop') : tr('Restore')}
          </CButton>
        </div>
      </CCardBody>
    </CCard>
  )
}

// `live` - useAquariumLive's result (a real aquarium only).
const ControlTab = ({ live }) => {
  const edits = useConfigEdits(live)
  const [restoreError, setRestoreError] = useState(null)
  if (!live.control) return <CAlert color="info">{tr('This aquarium has no control process.')}</CAlert>
  // the cards show the edits at once (before the reload)
  const shown = {
    ...live,
    control: { ...live.control, config: edits.config('control') },
    ...(live.co2 ? { co2: { ...live.co2, config: edits.config('co2') } } : {}),
    ...(live.light ? { light: { ...live.light, config: edits.config('light') } } : {}),
  }
  const view = servicesView(shown)
  const cfg = configsOf(shown)
  const snap = live.snap
  const ctl = (...path) => ({ owner: 'control', path })

  // AUTO - the module's own sensor mode: aeration by O2, CO2 by pH.
  const autoOf = (id) => {
    if (id === 'aeration' && snap.waterQuality && !roleMissing(snap, 'do-saturation')) {
      const on = cfg.control.aeration.mode === 'oxygen'
      return { on, title: on ? tr('AUTO: by dissolved O2 - off: by schedule') : tr('AUTO off: by schedule - on: by dissolved O2') }
    }
    if (id === 'co2' && live.co2 && !roleMissing(snap, 'ph')) {
      const on = cfg.co2.mode !== 'schedule'
      return { on, title: on ? tr('AUTO: by pH - off: the whole window') : tr('AUTO off: the whole window - on: by pH') }
    }
    return null
  }
  const toggleAuto = (id, on) => {
    if (id === 'aeration') return edits.commit(ctl('aeration', 'mode'), on ? 'oxygen' : 'schedule')
    // CO2: back to the sensor mode used last (remembered in the service)
    if (on) return edits.commit({ owner: 'co2', path: ['mode'] }, cfg.services.co2.autoMode ?? 'phDrop')
    edits.commit(ctl('services', 'co2', 'autoMode'), cfg.co2.mode)
    return edits.commit({ owner: 'co2', path: ['mode'] }, 'schedule')
  }

  // --- maintenance
  const m = cfg.control.maintenance
  const current = currentState(view, cfg, live)
  const setMaintenance = (changes) =>
    edits.commitMany(
      'control',
      Object.entries(changes).map(([k, v]) => [['maintenance', k], v]),
    )
  // back to the normal state - the server's one routine (also the control
  // process's when the countdown ends)
  // a remote one's: its period ends now, its own control process does the rest
  const restore = () =>
    live.remote
      ? setMaintenance({ endsAt: new Date().toISOString() })
      : request(`/aquarium-maintenance/${live.aquarium.id}/restore`, { method: 'POST' })
      .then(() => {
        setRestoreError(null)
        live.refresh()
      })
      .catch((err) => setRestoreError(err.message))

  return (
    <div className="d-flex flex-column gap-3">
      <style>{CSS}</style>
      {(edits.error || restoreError) && <CAlert color="danger">{edits.error || restoreError}</CAlert>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(14rem, 1fr))', gap: '0.75rem' }}>
        <MaintenanceCard
          m={m}
          current={current}
          onSaveNormal={() => setMaintenance({ normal: current, normalSavedAt: new Date().toISOString() })}
          onDuration={(durationMin) => setMaintenance({ durationMin })}
          onStart={() => {
            const start = Date.now()
            setMaintenance({ startedAt: new Date(start).toISOString(), endsAt: new Date(start + m.durationMin * 60000).toISOString() })
          }}
          onRestore={restore}
        />
        {view.map((s) => (
          <ServiceCard
            key={s.id}
            s={s}
            auto={autoOf(s.id)}
            onToggle={() =>
              // the light's switch is the light process's own `lightOn`
              s.id === 'light'
                ? edits.commit({ owner: 'light', path: ['lightOn'] }, !s.config.enabled)
                : edits.commit(ctl('services', s.id, 'enabled'), !s.config.enabled)
            }
            onAuto={(e) => toggleAuto(s.id, e.target.checked)}
          />
        ))}
      </div>
    </div>
  )
}

export default ControlTab

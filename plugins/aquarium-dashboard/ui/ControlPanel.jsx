import React from 'react'
import { CBadge } from '@coreui/react'
import { formatValue } from './gaugeModel'
import { formatNumber } from '../../aquarium/ui/fields'
import { CABINET } from './panelTheme'
import { useSeriesSource } from './seriesSource'
import { withControlDefaults } from '../../aquarium/controlConfig.ts'
import { ServiceIcon, HistoryIcon, ICON_TOGGLE_CSS, IconToggle, LightIcon } from './controlIcons'

// The control panel in the cabinet, right of the photo (AGENTS_TO_DO.md
// 2026-10-11, AQUARIUM V5.png; the service block / tab before). On top
// the cabinet's nameplate - the aquarium's name (a chooser when there are
// several) - and three icons: Light (shows / hides the light panel above
// the tank), History and Service (each opens its popup, `onOpen`; Tasks
// went into History, 2026-10-14). Under it the upcoming maintenance,
// soonest first, scrolling while the title row stays put. Each item's
// label (AGENTS_TO_DO.md 2026-10-13): yellow - due soon / not critical
// (tests, calibrations, a cartridge or the lamp running out), red - a
// supply ended or an error zone (a bottle, the CO2, a cartridge empty,
// the bio-filter clogged); a click opens the item's maintenance popup.
// Live (2026-10-09): days from the elements plus the base process's own
// state (UV lamp hours, due manual tests and probe calibrations, the
// next water-change dose). The demo keeps fixed values for what it
// doesn't simulate (MAINTENANCE_STUBS).

// Demo only.
const MAINTENANCE_STUBS = [
  { id: 'waterChange', title: 'Water change', detail: '20 % of the volume', days: 3 },
  { id: 'glass', title: 'Glass cleaning', detail: 'Front and side panes', days: 2 },
  { id: 'uvLamp', title: 'UV lamp replacement', detail: 'Lamp hours: 6 400 of 9 000', days: 108 },
  { id: 'pumpService', title: 'Circulation pump service', detail: 'Impeller and housing', days: 41 },
]
const DAY_MS = 86400000
const HOUR_MS = 3600000

// The bio-filter's clogging growth, % a day: the least-squares slope of
// its history since the last cleaning (the recorded one, or the last drop
// of the curve); null - not known yet (under a day of data, not growing).
export const cloggingPerDay = (points, cleanedAt) => {
  if (!points || points.length < 3) return null
  let from = 0
  points.forEach((p, i) => {
    if ((cleanedAt && p.t < cleanedAt) || (i > 0 && p.v < points[i - 1].v - 5)) from = i
  })
  const xs = points.slice(from)
  if (xs.length < 3 || xs[xs.length - 1].t - xs[0].t < DAY_MS) return null
  const mt = xs.reduce((a, p) => a + p.t, 0) / xs.length
  const mv = xs.reduce((a, p) => a + p.v, 0) / xs.length
  const den = xs.reduce((a, p) => a + (p.t - mt) ** 2, 0)
  const slope = den > 0 ? (xs.reduce((a, p) => a + (p.t - mt) * (p.v - mv), 0) / den) * DAY_MS : 0
  return slope > 0 ? slope : null
}

// A value's zone on its lower limits; the worse of several zones.
const zoneBelow = (value, l) =>
  value == null || !l ? null : l.errLow != null && value <= l.errLow ? 'error' : l.warnLow != null && value <= l.warnLow ? 'warning' : null
const worst = (...zones) => (zones.includes('error') ? 'error' : zones.includes('warning') ? 'warning' : null)
// The label's color: an error zone red; a warning zone, due now or within a week yellow.
const urgency = (item) =>
  item.zone === 'error' ? 'danger' : item.zone === 'warning' || (item.days != null && item.days <= 7) ? 'warning' : 'success'
const dueLabel = (days) => (days == null ? '-' : days < 1 ? (days <= 0 ? 'Now' : 'today') : `${Math.round(days)} d`)

// From the base process's metrics (control.ts) and settings.
const liveItems = (control) => {
  const m = control?.metrics ?? {}
  const cfg = withControlDefaults(control?.config ?? {})
  const items = []
  // a consumable never set up here (a new aquarium): due now (2026-10-16)
  if (m.uvLampSetupNeeded) {
    items.push({
      id: 'uvLamp',
      title: 'UV lamp',
      detail: 'Not set up - replace it and enter its life',
      days: 0,
      zone: 'error',
      popup: true,
    })
  } else if (typeof m.uvLampHoursLeft === 'number') {
    const hoursPerDay = cfg.uv.windows.reduce((sum, w) => {
      const [a, b] = [w.on, w.off].map((t) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60)
      return sum + (b > a ? b - a : 24 - a + b)
    }, 0)
    items.push({
      id: 'uvLamp',
      title: 'UV lamp replacement',
      detail: `${Math.round(m.uvLampHoursLeft)} lamp hours left`,
      days: hoursPerDay > 0 ? m.uvLampHoursLeft / hoursPerDay : null,
      zone: m.uvLampHoursLeft <= 0 ? 'error' : null,
      popup: true,
    })
  }
  if (m.services?.testsDue?.length) {
    items.push({ id: 'tests', title: 'Manual water tests', detail: m.services.testsDue.join(', '), days: 0, zone: 'warning', popup: true })
  }
  if (m.services?.calibrationDue?.length) {
    items.push({
      id: 'calibration',
      title: 'Probe calibration',
      detail: m.services.calibrationDue.join(', '),
      days: 0,
      zone: 'warning',
      popup: true,
    })
  }
  const times = cfg.waterChange.times
  if (times.length > 0 && m.dosePerSlotL) {
    const now = new Date()
    const minute = now.getHours() * 60 + now.getMinutes()
    const next = times
      .map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)))
      .sort((a, b) => a - b)
      .find((t) => t > minute)
    items.push({
      id: 'waterChange',
      title: 'Water change (automatic)',
      detail: `${formatNumber(m.dosePerSlotL, 1)} L at ${times.length} times a day`,
      days: next !== undefined ? (next - minute) / 1440 : (1440 - minute + Number(times[0].slice(0, 2)) * 60) / 1440,
    })
  }
  return items
}

// `cloggingRate` - % a day (cloggingPerDay), null - not known.
const maintenanceItems = (el, control, cloggingRate, dosing) => {
  const items = control ? liveItems(control) : [...MAINTENANCE_STUBS]
  ;['1', '2', '3'].forEach((n) => {
    const c = el[`cartridge${n}`]
    if (c && c.state !== 'absent' && c.setupNeeded) {
      items.push({
        id: `cartridge${n}`,
        title: `Water filter: ${c.name} cartridge`,
        detail: 'Not set up - replace it and enter its resource',
        days: 0,
        zone: 'error',
        popup: true,
      })
      return
    }
    if (!c || c.state === 'absent' || c.daysLeft == null) return
    items.push({
      id: `cartridge${n}`,
      title: `Water filter: ${c.name} cartridge`,
      detail: c.leftL != null ? `${Math.max(0, Math.round(c.leftL))} L left` : 'Cartridge replacement',
      days: c.daysLeft,
      zone: zoneBelow(c.value, c.limits),
      popup: true,
    })
  })
  if (el.co2Days && el.co2Days.state !== 'absent') {
    const pressure = el.co2Days.extra?.find((x) => x.key === 'pressure')
    items.push({
      id: 'co2',
      title: 'CO2 cylinder',
      detail: pressure?.value != null ? `Refill - ${formatValue(pressure)} bar now` : 'Refill',
      days: el.co2Days.value,
      zone: worst(zoneBelow(pressure?.value, pressure?.limits), zoneBelow(el.co2Days.value, el.co2Days.limits)),
      popup: true,
    })
  }
  if (el.clogging && el.clogging.state !== 'absent' && el.clogging.value != null) {
    const limit = el.clogging.limits?.errHigh ?? el.clogging.limits?.max ?? 100
    items.push({
      id: 'bioFilter',
      title: 'Bio-filter cleaning',
      detail: `Clogging ${Math.round(el.clogging.value)} %`,
      days: cloggingRate ? Math.max(0, (limit - el.clogging.value) / cloggingRate) : null,
      zone:
        el.clogging.limits?.errHigh != null && el.clogging.value >= el.clogging.limits.errHigh
          ? 'error'
          : el.clogging.limits?.warnHigh != null && el.clogging.value >= el.clogging.limits.warnHigh
            ? 'warning'
            : null,
      popup: true,
    })
  }
  ;['1', '2', '3', '4', '5'].forEach((n) => {
    const bottle = el[`bottle${n}`]
    if (!bottle || bottle.state === 'absent' || bottle.daysLeft == null) return
    items.push({
      id: `bottle${n}`,
      title: `Fertilizer ${bottle.fertilizer}`,
      detail: `Bottle ${Math.round(bottle.value)} % of ${bottle.volumeL} L`,
      days: bottle.daysLeft,
      color: bottle.capColor,
      zone: zoneBelow(bottle.value, bottle.limits),
      popup: true,
    })
  })
  // the fertilizer channels not calibrated (a new dosing module): calibrate the
  // bottle levels, then fill them, and the pumps (Service -> Calibration)
  const uncalibrated = (dosing?.metrics?.channels ?? []).filter((c) => c.enabled !== false && (!c.levelCalibrated || !c.mlPerSec))
  if (uncalibrated.length > 0) {
    items.push({
      id: 'dosingSetup',
      title: 'Fertilizer channels',
      detail: `Calibrate (Service -> Calibration), then fill: ${uncalibrated.map((c) => c.name).join(', ')}`,
      days: 0,
      zone: 'error',
    })
  }
  // an item without a date yet (the clogging trend unknown) keeps its place last
  return items.filter((i) => i.days != null || i.popup).sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity))
}

// Title row height and its contents as shares of the cabinet's width
// (AQUARIUM V5.png: 43 px row, 34 px icons, 17 px name of 931 px), kept
// usable on a narrow screen.
const ROW_HEIGHT = 'clamp(2.75rem, 4.6cqw, 4.5rem)'
const ICON_SIZE = 'clamp(1.75rem, 3.4cqw, 3.1rem)'
const NAME_SIZE = 'clamp(1.05rem, 1.9cqw, 1.8rem)'
const NAMEPLATE_FONT = "Georgia, 'Palatino Linotype', 'Book Antiqua', 'Times New Roman', serif"

// The aquarium's name, as on a nameplate: a slanted serif. With several
// aquariums it is the chooser.
const Nameplate = ({ name, aquariums, currentId, onSelect }) => {
  const style = {
    fontFamily: NAMEPLATE_FONT,
    fontStyle: 'italic',
    fontWeight: 700,
    fontSize: NAME_SIZE,
    letterSpacing: '0.01em',
    minWidth: 0,
  }
  if (!aquariums || aquariums.length < 2) {
    return (
      <span className="text-truncate" style={style}>
        {name}
      </span>
    )
  }
  // the browser's own arrow sits right at the text's end - drawn here
  // instead, a word space after the name
  return (
    <label className="d-inline-flex align-items-center" style={{ minWidth: 0, cursor: 'pointer', marginBottom: 0 }}>
      <select
        className="text-truncate"
        title="Choose the aquarium to show"
        aria-label="Aquarium"
        value={currentId}
        onChange={(e) => onSelect(Number(e.target.value))}
        style={{ ...style, appearance: 'none', border: 'none', background: 'transparent', color: 'inherit', padding: 0, cursor: 'pointer' }}
      >
        {aquariums.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <svg
        viewBox="0 0 10 6"
        aria-hidden="true"
        style={{ width: '0.55em', height: '0.35em', marginLeft: '0.35em', flex: 'none', fontSize: NAME_SIZE }}
      >
        <path d="M0 0h10L5 6z" fill="currentColor" />
      </svg>
    </label>
  )
}

// `live` - useAquariumLive's result, absent in the demo. `lightShown` /
// `lightAvailable` / `onToggleLight` - the light panel switch;
// `onOpen(popup, item)` - 'history' | 'service' | 'maintenance' (with the
// item's id).
const ControlPanel = ({ elements, live, name, onSelectAquarium, lightShown, lightAvailable, onToggleLight, onOpen }) => {
  const el = Object.fromEntries(elements.map((e) => [e.id, e]))
  // the clogging of the last 30 days (to the hour - one fetch an hour)
  const source = useSeriesSource()
  const hour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
  const clogging =
    el.clogging && el.clogging.state !== 'absent' ? source('clogging.main', el.clogging, { start: hour - 30 * DAY_MS, end: hour }) : null
  const items = maintenanceItems(el, live?.control, cloggingPerDay(clogging, live?.control?.metrics?.filterCleanedAt), live?.dosing)
  return (
    // fills the row the photo sets; only the list under the title scrolls
    // a light surface (CABINET.panel) in either page theme - its text and
    // badges keep the light theme's colors
    <div
      data-coreui-theme="light"
      className="d-flex flex-column"
      style={{
        position: 'absolute',
        inset: 0,
        color: 'var(--cui-body-color)',
        borderLeft: '1px solid var(--cui-border-color)',
        background: CABINET.panel,
      }}
    >
      <style>{ICON_TOGGLE_CSS}</style>
      {/* the icons run to the panel's right padding (AQUARIUM V6.png) -
          the title row reserves no scrollbar width, only the list does */}
      <div
        className="d-flex align-items-center justify-content-between gap-2 px-3 border-bottom flex-shrink-0"
        style={{ height: ROW_HEIGHT, '--aq-icon-size': ICON_SIZE }}
      >
        {/* no chooser when the dashboard shows one fixed aquarium (onSelectAquarium null) */}
        <Nameplate
          name={name}
          aquariums={onSelectAquarium ? live?.aquariums : null}
          currentId={live?.aquarium?.id}
          onSelect={onSelectAquarium}
        />
        <div className="d-flex align-items-center flex-shrink-0" style={{ gap: 'clamp(0.5rem, 1.5cqw, 1.4rem)' }}>
          <IconToggle
            title={
              !lightAvailable
                ? 'Light control - no light is attached to this aquarium'
                : lightShown
                  ? 'Light control - hide the main light panel above the aquarium'
                  : 'Light control - show the main light panel above the aquarium'
            }
            active={lightAvailable && lightShown}
            disabled={!lightAvailable}
            onClick={onToggleLight}
          >
            <LightIcon />
          </IconToggle>
          <IconToggle
            title="History - parameter charts, logs, statistics, manual tests, calibrations and changes"
            onClick={() => onOpen('history')}
          >
            <HistoryIcon />
          </IconToggle>
          <IconToggle
            title="Service - control, devices, dosing, calibration, profile, settings and safety"
            onClick={() => onOpen('service')}
          >
            <ServiceIcon />
          </IconToggle>
        </div>
      </div>
      <div className="flex-grow-1" style={{ overflowY: 'auto', minHeight: 0, scrollbarGutter: 'stable' }}>
        {items.map((item, i) => (
          <div key={item.id} className={`d-flex align-items-center gap-2 px-3 py-1${i < items.length - 1 ? ' border-bottom' : ''}`}>
            {item.color && <span style={{ width: 10, height: 10, borderRadius: '50%', background: item.color, flex: 'none' }} />}
            <div className="flex-grow-1" style={{ minWidth: 0 }}>
              <div className="fw-semibold">{item.title}</div>
              <div className="small text-body-secondary text-truncate">{item.detail}</div>
            </div>
            {item.popup && live ? (
              <CBadge
                as="button"
                type="button"
                color={urgency(item)}
                className="flex-shrink-0 border-0"
                style={{ minWidth: '4.5rem', fontSize: '1em', cursor: 'pointer' }}
                title={`${item.title} - open`}
                onClick={() => onOpen('maintenance', item.id)}
              >
                {dueLabel(item.days)}
              </CBadge>
            ) : (
              <CBadge color={urgency(item)} className="flex-shrink-0" style={{ minWidth: '4.5rem', fontSize: '1em' }}>
                {dueLabel(item.days)}
              </CBadge>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export default ControlPanel

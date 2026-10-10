import React from 'react'
import { CBadge } from '@coreui/react'
import { formatValue } from './gaugeModel'
import { formatNumber } from '../../aquarium/ui/fields'
import { CABINET } from './panelTheme'
import { ConfigIcon, HistoryIcon, ICON_TOGGLE_CSS, IconToggle, LightIcon, TasksIcon } from './controlIcons'

// The control panel in the cabinet, right of the photo (AGENTS_TO_DO.md
// 2026-10-11, AQUARIUM V5.png; the service block / tab before). On top
// the cabinet's nameplate - the aquarium's name (a chooser when there are
// several) - and four icons: Light (shows / hides the light panel above
// the tank), History, Tasks and Config (each opens its popup, `onOpen`).
// Under it the upcoming maintenance, soonest first, scrolling while the
// title row stays put.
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
// Bio-filter: clogging grows about this much per day until cleaning at
// the red limit.
const CLOGGING_PER_DAY = 1.1

// Urgency colors by days left.
const urgency = (days) => (days <= 7 ? 'danger' : days <= 21 ? 'warning' : 'success')
const dueLabel = (days) => (days < 1 ? (days <= 0 ? 'Now' : 'today') : `${Math.round(days)} d`)

// From the base process's metrics (control.ts) and settings.
const liveItems = (control) => {
  const m = control?.metrics ?? {}
  const cfg = control?.config ?? {}
  const items = []
  if (typeof m.uvLampHoursLeft === 'number') {
    const hoursPerDay = (cfg.uv?.windows ?? [{ on: '12:00', off: '14:00' }]).reduce((sum, w) => {
      const [a, b] = [w.on, w.off].map((t) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60)
      return sum + (b > a ? b - a : 24 - a + b)
    }, 0)
    items.push({ id: 'uvLamp', title: 'UV lamp replacement', detail: `${Math.round(m.uvLampHoursLeft)} lamp hours left`, days: hoursPerDay > 0 ? m.uvLampHoursLeft / hoursPerDay : null })
  }
  if (m.services?.testsDue?.length) {
    items.push({ id: 'tests', title: 'Manual water tests', detail: m.services.testsDue.join(', '), days: 0 })
  }
  if (m.services?.calibrationDue?.length) {
    items.push({ id: 'calibration', title: 'Probe calibration', detail: m.services.calibrationDue.join(', '), days: 0 })
  }
  const times = cfg.waterChange?.times ?? []
  if (times.length > 0 && m.dosePerSlotL) {
    const now = new Date()
    const minute = now.getHours() * 60 + now.getMinutes()
    const next = times.map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))).sort((a, b) => a - b).find((t) => t > minute)
    items.push({ id: 'waterChange', title: 'Water change (automatic)', detail: `${formatNumber(m.dosePerSlotL, 1)} L at ${times.length} times a day`, days: next !== undefined ? (next - minute) / 1440 : (1440 - minute + Number(times[0].slice(0, 2)) * 60) / 1440 })
  }
  return items
}

const maintenanceItems = (el, control) => {
  const items = control ? liveItems(control) : [...MAINTENANCE_STUBS]
  ;['1', '2', '3'].forEach((n) => {
    const c = el[`cartridge${n}`]
    if (!c || c.state === 'absent' || c.daysLeft == null) return
    items.push({
      id: `cartridge${n}`,
      title: `Water filter: ${c.name} cartridge`,
      detail: c.leftL != null ? `${Math.max(0, Math.round(c.leftL))} L left` : 'Cartridge replacement',
      days: c.daysLeft,
    })
  })
  if (el.co2Days && el.co2Days.state !== 'absent') {
    const pressure = el.co2Days.extra?.find((x) => x.key === 'pressure')
    items.push({
      id: 'co2',
      title: 'CO2 cylinder',
      detail: pressure?.value != null ? `Refill - ${formatValue(pressure)} bar now` : 'Refill',
      days: el.co2Days.value,
    })
  }
  if (el.clogging && el.clogging.state !== 'absent' && el.clogging.value != null) {
    const limit = el.clogging.limits?.errHigh ?? el.clogging.limits?.max ?? 100
    items.push({
      id: 'bioFilter',
      title: 'Bio-filter cleaning',
      detail: `Clogging ${Math.round(el.clogging.value)} %`,
      days: Math.max(0, (limit - el.clogging.value) / CLOGGING_PER_DAY),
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
    })
  })
  return items.filter((i) => i.days != null).sort((a, b) => a.days - b.days)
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
  const style = { fontFamily: NAMEPLATE_FONT, fontStyle: 'italic', fontWeight: 700, fontSize: NAME_SIZE, letterSpacing: '0.01em', minWidth: 0 }
  if (!aquariums || aquariums.length < 2) {
    return (
      <span className="text-truncate" style={style}>
        {name}
      </span>
    )
  }
  return (
    <select
      className="text-truncate"
      title="Choose the aquarium to show"
      aria-label="Aquarium"
      value={currentId}
      onChange={(e) => onSelect(Number(e.target.value))}
      style={{ ...style, border: 'none', background: 'transparent', color: 'inherit', padding: 0, cursor: 'pointer' }}
    >
      {aquariums.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  )
}

// `live` - useAquariumLive's result, absent in the demo. `lightShown` /
// `lightAvailable` / `onToggleLight` - the light panel switch;
// `onOpen(popup)` - 'history' | 'tasks' | 'config'.
const ControlPanel = ({ elements, live, name, onSelectAquarium, lightShown, lightAvailable, onToggleLight, onOpen }) => {
  const el = Object.fromEntries(elements.map((e) => [e.id, e]))
  const items = maintenanceItems(el, live?.control)
  return (
    // fills the row the photo sets; only the list under the title scrolls
    // a light surface (CABINET.panel) in either page theme - its text and
    // badges keep the light theme's colors
    <div data-coreui-theme="light" className="d-flex flex-column" style={{ position: 'absolute', inset: 0, color: 'var(--cui-body-color)', borderLeft: '1px solid var(--cui-border-color)', background: CABINET.panel }}>
      <style>{ICON_TOGGLE_CSS}</style>
      {/* both parts reserve the scrollbar's width, so the icons end right
          above the badges */}
      <div
        className="d-flex align-items-center justify-content-between gap-2 px-3 border-bottom flex-shrink-0"
        style={{ height: ROW_HEIGHT, overflowY: 'hidden', scrollbarGutter: 'stable', '--aq-icon-size': ICON_SIZE }}
      >
        <Nameplate name={name} aquariums={live?.aquariums} currentId={live?.aquarium?.id} onSelect={onSelectAquarium} />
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
          <IconToggle title="History - parameter charts, logs and statistics" onClick={() => onOpen('history')}>
            <HistoryIcon />
          </IconToggle>
          <IconToggle title="Tasks - manual water tests and probe calibration" onClick={() => onOpen('tasks')}>
            <TasksIcon />
          </IconToggle>
          <IconToggle title="Config - gauge limits, targets and warning levels" onClick={() => onOpen('config')}>
            <ConfigIcon />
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
            <CBadge color={urgency(item.days)} className="flex-shrink-0" style={{ minWidth: '4.5rem', fontSize: '1em' }}>
              {dueLabel(item.days)}
            </CBadge>
          </div>
        ))}
      </div>
    </div>
  )
}

export default ControlPanel

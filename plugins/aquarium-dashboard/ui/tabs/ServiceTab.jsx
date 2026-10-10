import React from 'react'
import { CBadge } from '@coreui/react'
import aquariumImage from '../assets/aquarium-image.jpg'
import TestsAndCalibrationCard from '../../../aquarium/ui/TestsAndCalibrationCard'

// Service tab (AGENTS_TO_DO.md 2026-10-06): the latest aquarium photo on
// the left, the upcoming maintenance on the right - as tall as the photo,
// scrolling when longer - soonest first.
// Live (2026-10-09): days from the elements plus the base process's own
// state (UV lamp hours, due manual tests and probe calibrations, the
// next water-change dose), and the manual tests & calibration card under
// it. The demo keeps fixed values for what it doesn't simulate
// (MAINTENANCE_STUBS). The photo is still a bundled sample; later the
// newest of the periodic photos the AI analysis also uses.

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
    items.push({ id: 'uvLamp', title: 'UV lamp replacement', detail: `${m.uvLampHoursLeft} lamp hours left`, days: hoursPerDay > 0 ? m.uvLampHoursLeft / hoursPerDay : null })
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
    items.push({ id: 'waterChange', title: 'Water change (automatic)', detail: `${m.dosePerSlotL} L at ${times.length} times a day`, days: next !== undefined ? (next - minute) / 1440 : (1440 - minute + Number(times[0].slice(0, 2)) * 60) / 1440 })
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
      detail: pressure?.value != null ? `Refill - ${pressure.value} bar now` : 'Refill',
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

// `live` - useAquariumLive's result, absent in the demo.
const ServiceTab = ({ elements, live }) => {
  const el = Object.fromEntries(elements.map((e) => [e.id, e]))
  const items = maintenanceItems(el, live?.control)
  return (
    <>
    {/* the photo sets the row height; the list fills it and scrolls */}
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: '1rem' }}>
      <img src={aquariumImage} alt="Aquarium" style={{ width: '100%', display: 'block', borderRadius: 6 }} />
      <div style={{ position: 'relative', minHeight: '12rem' }}>
        <div className="border rounded" style={{ position: 'absolute', inset: 0, overflowY: 'auto' }}>
          <div className="px-3 py-2 border-bottom fw-semibold small text-body-secondary text-uppercase">Maintenance</div>
          {items.map((item, i) => (
            <div key={item.id} className={`d-flex align-items-center gap-2 px-3 py-1${i < items.length - 1 ? ' border-bottom' : ''}`}>
              {item.color && <span style={{ width: 10, height: 10, borderRadius: '50%', background: item.color, flex: 'none' }} />}
              <div className="flex-grow-1" style={{ minWidth: 0 }}>
                <div className="fw-semibold">{item.title}</div>
                <div className="small text-body-secondary text-truncate">{item.detail}</div>
              </div>
              <CBadge color={urgency(item.days)} className="flex-none" style={{ minWidth: '4.5rem', fontSize: '1em' }}>
                {dueLabel(item.days)}
              </CBadge>
            </div>
          ))}
        </div>
      </div>
    </div>
    {live?.aquarium && (
      <div className="mt-3">
        <TestsAndCalibrationCard aquariumNodeId={live.aquarium.id} services={live.control?.metrics?.services} />
      </div>
    )}
    </>
  )
}

export default ServiceTab

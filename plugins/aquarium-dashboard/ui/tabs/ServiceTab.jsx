import React from 'react'
import { CBadge } from '@coreui/react'
import aquariumImage from '../assets/aquarium-image.jpg'

// Service tab (AGENTS_TO_DO.md 2026-10-06): the latest aquarium photo on
// the left, the upcoming maintenance on the right - as tall as the photo,
// scrolling when longer - soonest first.
// Temporary: the photo is a bundled sample; later it is the newest one
// from the folder of periodic photos the AI analysis also uses. Days come
// from the demo elements where the panel has them, the rest are fixed
// demo values (MAINTENANCE_STUBS).

// Not on the panel yet - demo days until their real sources exist.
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

const maintenanceItems = (el) => {
  const items = [...MAINTENANCE_STUBS]
  if (el.filterDays && el.filterDays.state !== 'absent') {
    const liters = el.filterDays.extra?.find((x) => x.key === 'liters')
    items.push({
      id: 'filter',
      title: 'Water filter cartridge',
      detail: liters?.value != null ? `${Math.round(liters.value)} L left` : 'Cartridge replacement',
      days: el.filterDays.value,
    })
  }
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

const ServiceTab = ({ elements }) => {
  const el = Object.fromEntries(elements.map((e) => [e.id, e]))
  const items = maintenanceItems(el)
  return (
    // the photo sets the row height; the list fills it and scrolls
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: '1rem' }}>
      <img src={aquariumImage} alt="Aquarium" style={{ width: '100%', display: 'block', borderRadius: 6 }} />
      <div style={{ position: 'relative', minHeight: '12rem' }}>
        <div className="border rounded" style={{ position: 'absolute', inset: 0, overflowY: 'auto' }}>
          <div className="px-3 py-2 border-bottom fw-semibold small text-body-secondary text-uppercase">Maintenance</div>
          {items.map((item) => (
            <div key={item.id} className="d-flex align-items-center gap-2 px-3 py-2 border-bottom">
              {item.color && <span style={{ width: 10, height: 10, borderRadius: '50%', background: item.color, flex: 'none' }} />}
              <div className="flex-grow-1" style={{ minWidth: 0 }}>
                <div className="fw-semibold">{item.title}</div>
                <div className="small text-body-secondary text-truncate">{item.detail}</div>
              </div>
              <CBadge color={urgency(item.days)} className="flex-none" style={{ minWidth: '4.5rem' }}>
                {Math.round(item.days)} d
              </CBadge>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default ServiceTab

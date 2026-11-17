import React, { useRef, useState } from 'react'
import { CButton, CCard, CCardBody, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { LIGHT_PARENT } from '../../../../aquarium/services.ts'
import { DEVICE_ICONS } from '../../deviceIcons'
import ScheduleModal from '../../ScheduleModal'
import { configsOf, SERVICE_NAMES } from '../../serviceModel'
import { ScheduleIcon } from '../../serviceIcons'
import { NARROW_ONLY, WIDE_ONLY, WIDE_ONLY_INLINE, cx } from 'src/components/table/narrow'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Service -> Settings -> Schedules (AGENTS_TO_DO.md 2026-10-14; was the
// calendar on each Control card): every service the aquarium has with
// its schedule in short and the gaps against its parents' schedules;
// Edit opens the service's schedule form (ScheduleModal - each schedule
// is its module's own setting). The light's schedule is its program -
// the Main Light tab.

const windowsText = (list) => (list?.length ? list.map((w) => `${w.on}-${w.off}`).join(', ') : 'never')

// A service's schedule in words.
const scheduleText = (id, cfg, live) => {
  switch (id) {
    case 'filtration':
    case 'heating':
      return windowsText(cfg.services[id].schedule)
    case 'aeration':
      return cfg.control.aeration.mode === 'oxygen'
        ? t('By O2 (AUTO); fallback {{windowsText}}', { windowsText: windowsText(cfg.control.aeration.windows) })
        : windowsText(cfg.control.aeration.windows)
    case 'waterExchange':
      return t('Doses at {{v0}}', { v0: cfg.control.waterChange.times.join(', ') || 'no time' })
    case 'co2':
      return live.light
        ? t('From {{startBeforeLightMin}} min before the light comes on to {{stopBeforeLightEndMin}} min before it goes off', { startBeforeLightMin: cfg.co2.window.startBeforeLightMin, stopBeforeLightEndMin: cfg.co2.window.stopBeforeLightEndMin })
        : windowsText(cfg.co2.window.schedule)
    case 'nutrition':
      return live.light && cfg.dosing.timing.mode === 'beforeLight'
        ? t('{{beforeLightMin}} min before the light comes on', { beforeLightMin: cfg.dosing.timing.beforeLightMin })
        : t('Daily at {{time}}', { time: cfg.dosing.timing.time })
    case 'uv':
      return windowsText(cfg.control.uv.windows)
    default:
      // an internal filter - its services schedule
      return id.startsWith('internalFilter') ? windowsText(cfg.services[id]?.schedule) : ''
  }
}

// `live` - useAquariumLive's result; `services` - servicesView;
// `onOpenTab(key)` - switches the Service popup's tab (the light's program).
const SchedulesPane = ({ live, services, onOpenTab }) => {
  const root = useRef(null)
  const [open, setOpen] = useState(null)
  const cfg = configsOf(live)
  const shown = services.filter((s) => s.installed)
  const container = root.current?.closest('.modal') ?? null
  return (
    <div ref={root}>
      <CCard className="shadow-sm">
        <CCardBody className="p-3">
          <CTable small borderless className="align-middle mb-0">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell className="small">{t('Service')}</CTableHeaderCell>
                <CTableHeaderCell className={cx(WIDE_ONLY, 'small')}>{t('Schedule')}</CTableHeaderCell>
                <CTableHeaderCell />
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {shown.map((s) => {
                const Icon = DEVICE_ICONS[s.icon]
                const light = s.id === LIGHT_PARENT
                const schedule = (
                  <>
                    <div className="small">
                      {light ? t('Its program (year / month / week / day profiles)') : scheduleText(s.id, cfg, live)}
                    </div>
                    {s.gaps.length > 0 && (
                      <div className="small text-danger">
                        {s.gaps.map((g) => t('{{v0}} doesn\'t run {{on}}-{{off}}', { v0: SERVICE_NAMES[g.parent], on: g.on, off: g.off })).join('; ')}
                      </div>
                    )}
                  </>
                )
                return (
                  <CTableRow key={s.id} className="border-top">
                    <CTableDataCell style={{ width: '14rem' }}>
                      <span className="d-inline-flex align-items-center gap-2 fw-semibold">
                        <span style={{ width: '1.6rem', height: '1.6rem', color: 'var(--cui-secondary-color)' }}>
                          <Icon />
                        </span>
                        {s.name}
                      </span>
                      {/* a phone: the schedule under the service - no column of its own */}
                      <div className={NARROW_ONLY}>{schedule}</div>
                    </CTableDataCell>
                    <CTableDataCell className={WIDE_ONLY}>{schedule}</CTableDataCell>
                    <CTableDataCell className="text-end text-nowrap" style={{ width: '1%' }}>
                      <CButton
                        size="sm"
                        color={s.gaps.length > 0 ? 'danger' : 'primary'}
                        variant="outline"
                        className="d-inline-flex align-items-center gap-1"
                        onClick={() => (light ? onOpenTab?.('mainLight') : setOpen(s.id))}
                        title={light ? t('The light program - Main Light') : t('{{name}} - edit the schedule', { name: s.name })}
                      >
                        <span style={{ width: '1.1rem', height: '1.1rem' }}>
                          <ScheduleIcon />
                        </span>
                        <span className={WIDE_ONLY_INLINE}>{light ? t('Main Light') : t('Edit')}</span>
                      </CButton>
                    </CTableDataCell>
                  </CTableRow>
                )
              })}
            </CTableBody>
          </CTable>
        </CCardBody>
      </CCard>
      {open && (
        <ScheduleModal service={services.find((s) => s.id === open)} live={live} container={container} onClose={() => setOpen(null)} />
      )}
    </div>
  )
}

export default SchedulesPane

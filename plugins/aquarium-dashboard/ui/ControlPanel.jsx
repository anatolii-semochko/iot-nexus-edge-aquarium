import React from 'react'
import { CBadge } from '@coreui/react'
import { CABINET } from './panelTheme'
import { STACK_BELOW_PX } from './AquariumCabinet'
import { helpFor } from 'src/components/help/Help'
import { useSeriesSource } from './seriesSource'
import { useDashboardSource } from './dashboardSource'
import { ServiceIcon, HistoryIcon, ICON_TOGGLE_CSS, IconToggle, LightIcon } from './controlIcons'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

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
// Live: the base process's list (its metrics.maintenance - computed on
// the server, aquarium/maintenance.ts, 2026-10-16); without a live
// aquarium - the dashboard source's (dashboardSource.jsx - the demo's).

// The label's color: an error zone red; a warning zone, due now or within a week yellow.
const urgency = (item) =>
  item.zone === 'error' ? 'danger' : item.zone === 'warning' || (item.days != null && item.days <= 7) ? 'warning' : 'success'
export const dueLabel = (days) => (days == null ? '-' : days < 1 ? (days <= 0 ? t('Now') : t('today')) : t('{{n}} d', { n: Math.round(days) }))
/** Both texts of an item in the interface's language (aquarium/maintenance.ts `i18n`; an older process's - English). */
const itemText = (item, key) => (item.i18n ? t(item.i18n[key].template, item.i18n[key].params) : item[key])

// Title row height and its contents as shares of the cabinet's width
// (AQUARIUM V5.png: 43 px row, 34 px icons, 17 px name of 931 px), kept
// usable on a narrow screen.
const ROW_HEIGHT = 'clamp(2.75rem, 4.6cqw, 4.5rem)'
const ICON_SIZE = 'clamp(1.75rem, 3.4cqw, 3.1rem)'
const NAME_SIZE = 'clamp(1.05rem, 1.9cqw, 1.8rem)'
const PANEL_STACKED_MAX = '26rem'
const PANEL_CSS = `
.aq-control-panel { position: absolute; inset: 0; }
@container (max-width: ${STACK_BELOW_PX}px) {
  .aq-control-panel { position: relative; inset: auto; max-height: ${PANEL_STACKED_MAX}; }
}`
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
        title={t('Choose the aquarium to show')}
        aria-label={t('Aquarium')}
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
  const series = useSeriesSource()
  const { maintenanceItems } = useDashboardSource()
  const items = live ? (live.control?.metrics?.maintenance ?? []) : (maintenanceItems?.(elements, series) ?? [])
  return (
    // fills the row the photo sets; only the list under the title scrolls
    // a light surface (CABINET.panel) in either page theme - its text and
    // badges keep the light theme's colors
    // stacked under the photo (a narrow dashboard) it has a height of its own - up to PANEL_STACKED_MAX
    <div
      data-coreui-theme="light"
      className="d-flex flex-column aq-control-panel"
      style={{ color: 'var(--cui-body-color)', background: CABINET.panel }}
    >
      <style>{ICON_TOGGLE_CSS + PANEL_CSS}</style>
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
                ? t('Light control - no light is attached to this aquarium')
                : lightShown
                  ? t('Light control - hide the main light panel above the aquarium')
                  : t('Light control - show the main light panel above the aquarium')
            }
            active={lightAvailable && lightShown}
            disabled={!lightAvailable}
            onClick={onToggleLight}
          >
            <LightIcon />
          </IconToggle>
          {!live?.remote && (<IconToggle
            title={t('History - parameter charts, logs, statistics, manual tests, calibrations and changes')}
            onClick={() => onOpen('history')}
          >
            <HistoryIcon />
          </IconToggle>)}
          <IconToggle
            title={t('Service - control, devices, dosing, calibration, profile, settings and safety')}
            onClick={() => onOpen('service')}
          >
            <ServiceIcon />
          </IconToggle>
        </div>
      </div>
      <div className="flex-grow-1" style={{ overflowY: 'auto', minHeight: 0, scrollbarGutter: 'stable' }} {...helpFor('aquarium.cabinet')}>
        {items.map((item, i) => (
          <div key={item.id} className={`d-flex align-items-center gap-2 px-3 py-1${i < items.length - 1 ? ' border-bottom' : ''}`}>
            {item.color && <span style={{ width: 10, height: 10, borderRadius: '50%', background: item.color, flex: 'none' }} />}
            <div className="flex-grow-1" style={{ minWidth: 0 }}>
              <div className="fw-semibold">{itemText(item, 'title')}</div>
              <div className="small text-body-secondary text-truncate">{itemText(item, 'detail')}</div>
            </div>
            {item.popup && live ? (
              <CBadge
                as="button"
                type="button"
                color={urgency(item)}
                className="flex-shrink-0 border-0"
                style={{ minWidth: '4.5rem', fontSize: '1em', cursor: 'pointer' }}
                title={t('{{title}} - open', { title: itemText(item, 'title') })}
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

import React, { useEffect, useState } from 'react'
import { CAlert, CCard, CCardBody, CFormSwitch, CSpinner } from '@coreui/react'
import { api, request } from 'src/api/client'
import { filtersOf, internalFiltersOf, optionalFiltersOf, optionalPackName, profileAbsentRoles } from '../../../aquarium/controlConfig.ts'
import { DEVICE_ICONS } from '../deviceIcons'
import GroupTitle from '../GroupTitle'
import { STATE_COLORS } from '../panelTheme'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Service -> Devices (AGENTS_TO_DO.md 2026-10-11): the devices of the
// aquarium's modules, as cards that wrap into rows with the width. A
// device registered by one of the aquarium's nodes can be switched off
// and on: switched off, its roles (unique per aquarium) go into the
// control process's `disabledRoles` and every aquarium process treats it
// as not installed (plugins/aquarium/context.ts) - within the topology
// cache's 30 s; the scene draws it as not installed and drops its
// readings at once (gauges.ts `valueInstalled`, liveModel.js). Only the
// modules (nodes) attached to this aquarium are listed; a device its
// module's node doesn't have shows greyed out, like the scene's
// placeholders.
//
// Each card is one piece of equipment - its device roles as the node
// types declare them (plugins/nodes/*/node.yaml `devices`; a pump and
// its current sensor are one card). Two cards aren't node devices: the
// optional filters - one pack, one card (the control settings'
// `optionalFilter`, named by its filters, e.g. "Sand Filter") and the main light (an attached,
// autonomous Light Control node, managed on its own page).

const CONTROL = 'aquarium-control'
const CO2 = 'aquarium-co2-control'
const WQ = 'aquarium-water-quality'
const DOSING = 'aquarium-nutrient-dosing'
const LIGHT = 'aquarium-light-control'

export const MODULE_NAMES = {
  [CONTROL]: t('Aquarium Control'),
  [CO2]: t('CO2 Control'),
  [WQ]: t('Water Quality'),
  [DOSING]: t('Nutrient Dosing'),
  [LIGHT]: t('Light Control'),
}

// [key, module, roles, name, icon]
const NODE_DEVICES = [
  ['waterTemp', CONTROL, ['water-temperature'], t('Water temperature probe'), 'thermometer'],
  ['roomTemp', CONTROL, ['room-temperature'], t('Room temperature probe'), 'roomThermometer'],
  ['heater', CONTROL, ['heater'], t('Heater'), 'heater'],
  ['pump', CONTROL, ['circulation-pump'], t('Circulation pump'), 'pump'],
  ['flow', CONTROL, ['circulation-flow'], t('Flow meter'), 'flowMeter'],
  ['airPump', CONTROL, ['aeration'], t('Air pump (O2)'), 'airPump'],
  ['uv', CONTROL, ['uv'], t('UV sterilizer'), 'uv'],
  ['level', CONTROL, ['level-high', 'level-low'], t('Water level switches'), 'level'],
  ['leak', CONTROL, ['leak'], t('Leak sensor'), 'level'],
  ['refill', CONTROL, ['fresh-water-valve', 'fresh-water-counter'], t('Fresh water refill'), 'tap'],
  ['supply', CONTROL, ['fresh-water-pressure'], t('Supply pressure sensor'), 'gauge'],
  // the internal filters' pumps - the k-th internal filter row (Profile) on its relay
  ...[1, 2, 3, 4, 5].map((n) => [`internalFilter${n}`, CONTROL, [`internal-filter-${n}`], t('Internal filter {{n}}', { n }), 'filter']),
  ['ph', CO2, ['ph', 'ph-temperature'], t('pH probe'), 'ph'],
  ['cylinder', CO2, ['cylinder-pressure'], t('CO2 cylinder pressure'), 'cylinder'],
  ['bubbles', CO2, ['bubble-counter'], t('Bubble counter'), 'bubbles'],
  ['co2Valve', CO2, ['co2-valve'], t('CO2 valve'), 'valve'],
  ['do', WQ, ['do-saturation', 'do-concentration'], t('Oxygen probe (DO)'), 'o2'],
  ['ec', WQ, ['conductivity'], t('Conductivity probe (EC)'), 'ec'],
  ['no3', WQ, ['nitrate'], t('Nitrate probe (NO3)'), 'no3'],
  ['nh4', WQ, ['ammonium'], t('Ammonium probe (NH4)'), 'nh4'],
  ...[1, 2, 3, 4, 5].flatMap((n) => [
    [`dosingPump${n}`, DOSING, [`pump-${n}`, `pump-${n}-current`], t('Dosing pump {{n}}', { n }), 'dosingPump'],
    [`bottle${n}`, DOSING, [`bottle-${n}-level`], t('Bottle level {{n}}', { n }), 'bottle'],
  ]),
].map(([key, module, roles, name, icon]) => ({ key, module, roles, name, icon }))

const STATUS = {
  active: { label: t('Active'), color: STATE_COLORS.active },
  off: { label: t('Switched off'), color: STATE_COLORS.inactive },
  absent: { label: t('Not installed'), color: STATE_COLORS.absent },
}

const DeviceCard = ({ icon, name, module, status, note, switchable, on, busy, onToggle, switchTitle }) => {
  const Icon = DEVICE_ICONS[icon]
  const s = STATUS[status]
  return (
    <CCard className="shadow-sm h-100" title={`${name} - ${s.label}${note ? ` (${note})` : ''}`}>
      <CCardBody className="d-flex flex-column align-items-center text-center gap-2 p-3">
        <div style={{ width: '3.5rem', height: '3.5rem', color: s.color }}>
          <Icon />
        </div>
        <div className={`fw-semibold lh-sm${status === 'absent' ? ' text-body-secondary' : ''}`}>{name}</div>
        <div className="small text-body-secondary lh-sm">{MODULE_NAMES[module]}</div>
        <div className="mt-auto d-flex align-items-center gap-2">
          {switchable && <CFormSwitch checked={on} disabled={busy} onChange={onToggle} title={switchTitle} aria-label={switchTitle} />}
          <span className="small fw-semibold" style={{ color: status === 'absent' ? 'var(--cui-secondary-color)' : s.color }}>
            {note && status === 'absent' ? note : s.label}
          </span>
        </div>
      </CCardBody>
    </CCard>
  )
}

// A module's group under its heading.
const Section = ({ title, children }) => (
  <div className="mb-4">
    <GroupTitle className="mb-3">{title}</GroupTitle>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(10.5rem, 1fr))', gap: '0.75rem' }}>{children}</div>
  </div>
)

// `live` - useAquariumLive's result (a real aquarium only).
const DevicesTab = ({ live }) => {
  const [nodes, setNodes] = useState(null) // the aquarium's nodes with their devices
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const memberIds = (live.members ?? []).map((n) => n.id).join(',')

  useEffect(() => {
    let cancelled = false
    Promise.all((live.members ?? []).map((n) => request(`/nodes/${n.id}`)))
      .then((list) => !cancelled && setNodes(list))
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberIds])

  if (error) return <CAlert color="danger">{error}</CAlert>
  if (!nodes) return <CSpinner size="sm" />
  const control = live.control
  const config = control?.config ?? {}
  const disabled = new Set(config.disabledRoles ?? [])
  // the equipment the profile says isn't there - shown greyed, nothing to switch
  const notInProfile = new Set(profileAbsentRoles(config))
  const dosingNames = live.dosing?.config?.channels ?? []
  // the internal filter rows - a card only for an existing row, named by it
  const internalRows = internalFiltersOf(filtersOf(config))
  const internalIndex = (entry) => (entry.key.startsWith('internalFilter') ? Number(entry.key.slice('internalFilter'.length)) - 1 : null)
  const shownEntry = (entry) => internalIndex(entry) === null || internalIndex(entry) < internalRows.length

  const saveConfig = async (changes) => {
    setBusy(true)
    setError(null)
    try {
      await api.setProcessConfig(control.id, changes)
      live.refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const cardOf = (entry) => {
    const node = nodes.find((n) => n.type === entry.module)
    const roles = node ? (node.devices ?? []).map((d) => d.capabilities?.role).filter((r) => entry.roles.includes(r)) : []
    const absent = roles.length > 0 && roles.every((r) => notInProfile.has(r))
    const installed = roles.length > 0 && !absent
    const on = installed && !roles.some((r) => disabled.has(r))
    const channel =
      entry.key.startsWith('dosingPump') || entry.key.startsWith('bottle') ? dosingNames[Number(entry.key.slice(-1)) - 1]?.name : null
    const k = internalIndex(entry)
    const name = channel ? `${entry.name} (${channel})` : k !== null ? internalRows[k].name || entry.name : entry.name
    const toggle = () => {
      const next = new Set(disabled)
      roles.forEach((r) => (on ? next.add(r) : next.delete(r)))
      saveConfig({ disabledRoles: [...next] })
    }
    return (
      <DeviceCard
        key={entry.key}
        icon={entry.icon}
        name={name}
        module={entry.module}
        status={!installed ? 'absent' : on ? 'active' : 'off'}
        note={absent ? t('None in the profile') : !installed ? t('Not installed') : null}
        switchable={installed && Boolean(control)}
        on={on}
        busy={busy}
        onToggle={toggle}
        switchTitle={
          on
            ? t('Switch {{name}} off - every aquarium process treats it as not installed', { name })
            : t('Switch {{name}} on - the aquarium\'s processes use it again', { name })
        }
      />
    )
  }

  // the optional filters - their rows in Service -> Profile -> Filters, the pack's on/off here
  const optional = optionalFiltersOf(filtersOf(config)).length > 0
  const filterCfg = { present: true, inLine: false, ...(config.optionalFilter ?? {}) }
  const filterName = optionalPackName(filtersOf(config))
  const lightNode = nodes.find((n) => n.type === LIGHT)

  return (
    <div>
      <div className="small text-body-secondary mb-3">
        {t('The equipment of this aquarium. Switch a device off while it is being serviced or is out of order - the aquarium stops using it and shows it greyed out.')}
      </div>
      {/* only the modules this aquarium has (the base is always there) */}
      {[CONTROL, CO2, WQ, DOSING]
        .filter((module) => nodes.some((n) => n.type === module))
        .map((module) => (
          <Section key={module} title={MODULE_NAMES[module]}>
            {/* the main light - the first card of the aquarium's own group
                (AGENTS_TO_DO.md 2026-10-15: no one-card group of its own) */}
            {module === CONTROL && lightNode && (
              <DeviceCard icon="light" name="Main light" module={LIGHT} status="active" note={t('Managed on its own page')} switchable={false} />
            )}
            {NODE_DEVICES.filter((d) => d.module === module && shownEntry(d)).map(cardOf)}
            {module === CONTROL && optional && (
              <DeviceCard
                icon="filter"
                name={filterName}
                module={CONTROL}
                status={filterCfg.present ? 'active' : 'off'}
                switchable={Boolean(control)}
                on={filterCfg.present}
                busy={busy}
                onToggle={() => saveConfig({ optionalFilter: { ...filterCfg, present: !filterCfg.present } })}
                switchTitle={
                  filterCfg.present
                    ? t('{{filterName}} - mark as not installed (the flow loop and the model leave it out)', { filterName })
                    : t('{{filterName}} - mark as installed', { filterName })
                }
              />
            )}
          </Section>
        ))}
    </div>
  )
}

export default DevicesTab

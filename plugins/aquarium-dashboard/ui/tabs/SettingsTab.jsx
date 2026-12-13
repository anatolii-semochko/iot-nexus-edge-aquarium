import React, { useEffect, useState } from 'react'
import { CAlert } from '@coreui/react'
import { api } from 'src/api/client'
import SubTabs, { activeSubTab } from 'src/components/SubTabs'
import { servicesView } from '../serviceModel'
import { LogsTabIcon, MessagesTabIcon, ParametersTabIcon, SchedulesTabIcon } from '../subTabIcons'
import LogsPane from './settings/LogsPane'
import MessagesPane from './settings/MessagesPane'
import ParametersPane from './settings/ParametersPane'
import SchedulesPane from './settings/SchedulesPane'
import { useConfigEdits } from './useConfigEdits'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-dashboard')

// Service -> Settings (AGENTS_TO_DO.md 2026-10-12 ... 2026-10-15): what is
// good for the aquarium - the user's choice, in sub-tabs:
// - Parameters - the manual tests' intervals, the light's daily energy,
//   the supplies (bottles, cartridges, the CO2 cylinder), the measured
//   values: targets (the services' controller settings), scales, zones,
//   alerts, probes; the CO2 mode, the TDS factor (settings/ParametersPane);
// - Schedules - when each service runs (settings/SchedulesPane);
// - Messages - every WEM level, the quiet hours;
// - Logs - how each logged value is recorded (settings/LogsPane).
// System holds how the equipment protects itself and which services need
// which. Every field is saved when it is left; the demo has the gauge
// settings only.

const TABS = [
  { key: 'parameters', label: tr('Parameters'), icon: <ParametersTabIcon /> },
  { key: 'schedules', label: tr('Schedules'), icon: <SchedulesTabIcon />, live: true },
  { key: 'messages', label: tr('Messages'), icon: <MessagesTabIcon /> },
  { key: 'logs', label: tr('Logs'), icon: <LogsTabIcon />, live: true },
]

// `elements` - the gauges (a demo frame included); `onValueChange(elementId,
// valueKey, changes)` - a gauge setting; `live` - useAquariumLive's result,
// null in the demo; `onOpenTab(key)` - switches the Service popup's tab.
const SettingsTab = ({ elements, onValueChange, live, onOpenTab }) => {
  const [tab, setTab] = useState('parameters')
  const [users, setUsers] = useState({})
  useEffect(() => {
    api
      .listUserDirectory()
      .then((rows) => setUsers(Object.fromEntries(rows.map((u) => [u.id, u]))))
      .catch(() => setUsers({}))
  }, [])
  const edits = useConfigEdits(live)
  // the views show the edits at once (before the reload)
  const shown = live && {
    ...live,
    ...(live.control ? { control: { ...live.control, config: edits.config('control') } } : {}),
    ...(live.co2 ? { co2: { ...live.co2, config: edits.config('co2') } } : {}),
    ...(live.dosing ? { dosing: { ...live.dosing, config: edits.config('dosing') } } : {}),
    ...(live.light ? { light: { ...live.light, config: edits.config('light') } } : {}),
  }
  const services = shown?.control ? servicesView(shown) : []
  const tabs = TABS.filter((t) => !t.live || live?.control)
  const active = activeSubTab(tabs, tab)
  const props = { elements, onValueChange, live: shown, edits, services, users, onOpenTab }

  return (
    <div>
      <SubTabs tabs={tabs} tab={active} onChange={setTab} size="md" />
      {edits.error && <CAlert color="danger">{edits.error}</CAlert>}
      {active === 'parameters' && <ParametersPane {...props} />}
      {active === 'schedules' && <SchedulesPane {...props} />}
      {active === 'messages' && <MessagesPane {...props} />}
      {active === 'logs' && <LogsPane {...props} />}
    </div>
  )
}

export default SettingsTab

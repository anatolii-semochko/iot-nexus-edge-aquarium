import React from 'react'
import { CAlert } from '@coreui/react'
import { CalibrationHistory, ManualTests } from '../../aquarium/ui/TestsAndCalibrationCard'
import DashboardModal from './DashboardModal'
import PhotoGallery from './PhotoGallery'
import ControlTab from './tabs/ControlTab'
import CalibrationTab, { hasCalibration } from './tabs/CalibrationTab'
import DevicesTab from './tabs/DevicesTab'
import DosingTab, { hasDosing } from './tabs/DosingTab'
import ProfileTab from './tabs/ProfileTab'
import SystemTab from './tabs/SystemTab'
import BackupTab from './tabs/BackupTab'
import { ExternalLightTab, MainLightTab } from './tabs/LightTabs'
import SettingsTab from './tabs/SettingsTab'
import HistoryTab from './tabs/HistoryTab'
import LogsTab from './tabs/LogsTab'
import StatisticTab from './tabs/StatisticTab'
import ChangesTab from './tabs/ChangesTab'
import MaintenancePopup from './MaintenancePopup'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-dashboard')

// The dashboard's popups (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5), opened
// from the cabinet: History (parameter charts, logs, statistics, the
// manual tests' and probe calibrations' records - entered through the
// MAINTENANCE labels and Service -> Calibration - and the
// settings' change log), Service (its services, devices, the light,
// dosing, calibration, the aquarium's profile, settings, safety, backups)
// - the control panel's icons -, the maintenance popup (a label of the
// MAINTENANCE list) and the photo gallery (the photo block). The open tab
// of each is remembered (`prefs.<popup>Tab`).

export const HISTORY_TABS = [
  { key: 'parameters', label: tr('Parameters') },
  { key: 'logs', label: tr('Logs') },
  { key: 'statistic', label: tr('Statistic') },
  { key: 'manualTests', label: tr('Manual Tests') },
  { key: 'calibration', label: tr('Calibration') },
  { key: 'changes', label: tr('Changes') },
]
// Calibration only when the aquarium has a probe.
const historyTabs = (live) =>
  live && !(live.control?.metrics?.services?.probes?.length > 0) ? HISTORY_TABS.filter((t) => t.key !== 'calibration') : HISTORY_TABS
// in the order of use - the rarely used ones last (AGENTS_TO_DO.md 2026-10-13)
export const SERVICE_TABS = [
  { key: 'control', label: tr('Control') },
  { key: 'devices', label: tr('Devices') },
  { key: 'mainLight', label: tr('Main Light') },
  { key: 'externalLight', label: tr('External Light') },
  { key: 'dosing', label: tr('Dosing') },
  { key: 'calibration', label: tr('Calibration') },
  { key: 'profile', label: tr('Profile') },
  { key: 'settings', label: tr('Settings') },
  { key: 'system', label: tr('System') },
  { key: 'backup', label: tr('Backup') },
]
// Main Light only with a light attached; Dosing / Calibration only with
// something to dose / calibrate (2026-10-16 - a bare tank has neither).
// Of a remote aquarium - the tabs that need its state and settings only (its devices, light programs, profile, records
// and backups are kept by its own system).
const REMOTE_TABS = ['control', 'dosing', 'settings', 'system']
const serviceTabs = (live) =>
  live
    ? SERVICE_TABS.filter(
        (t) =>
          (!live.remote || REMOTE_TABS.includes(t.key)) &&
          (t.key !== 'mainLight' || live.light) &&
          (t.key !== 'dosing' || hasDosing(live)) &&
          (t.key !== 'calibration' || hasCalibration(live)),
      )
    : SERVICE_TABS
// What needs a real aquarium (records of its own).
const NoAquarium = () => <CAlert color="info">{tr('Available for a real aquarium.')}</CAlert>

// The Service popup's tabs that need a real aquarium, by key.
const LIVE_TABS = {
  devices: DevicesTab,
  mainLight: MainLightTab,
  dosing: DosingTab,
  calibration: CalibrationTab,
  profile: ProfileTab,
  system: SystemTab,
  backup: BackupTab,
}

// One Service tab's content; Settings works in the demo too (the gauges).
const serviceTab = (tab, { live, settingsElements, onValueChange, setPrefs }) => {
  if (tab === 'settings')
    return (
      <SettingsTab
        elements={settingsElements}
        onValueChange={onValueChange}
        live={live}
        onOpenTab={(serviceTab) => setPrefs({ serviceTab })}
      />
    )
  if (tab === 'externalLight') return <ExternalLightTab />
  if (!live) return <NoAquarium />
  const Tab = LIVE_TABS[tab] ?? ControlTab
  return <Tab live={live} />
}

// `popup` - the open one or null; `live` - useAquariumLive's result, null
// in the demo; `elements` - what the scene shows (a demo frame
// included); `settingsElements` - the elements whose settings Service -> Settings
// edits.
// `maintenanceItem` - the MAINTENANCE item whose popup is open.
const DashboardPopups = ({
  popup,
  maintenanceItem,
  onClose,
  name,
  prefs,
  setPrefs,
  live,
  elements,
  settingsElements,
  onValueChange,
  onPhotosChanged,
}) => (
  <>
    <DashboardModal
      visible={popup === 'history'}
      onClose={onClose}
      title={tr('{{name}} - History', { name })}
      help="aquarium.history"
      tabs={historyTabs(live)}
      tab={prefs.historyTab}
      onTabChange={(historyTab) => setPrefs({ historyTab })}
    >
      {(tab) =>
        (tab === 'parameters' && <HistoryTab elements={elements} />) ||
        (tab === 'logs' && <LogsTab processes={live ? live.processes : undefined} />) ||
        (tab === 'statistic' && <StatisticTab live={live} />) ||
        (!live && <NoAquarium />) ||
        (tab === 'manualTests' && <ManualTests aquariumNodeId={live.aquarium.id} services={live.control?.metrics?.services} readOnly />) ||
        (tab === 'calibration' && <CalibrationHistory aquariumNodeId={live.aquarium.id} />) ||
        (tab === 'changes' && <ChangesTab live={live} />)
      }
    </DashboardModal>
    <MaintenancePopup visible={popup === 'maintenance'} item={maintenanceItem} live={live} elements={elements} onClose={onClose} />
    <DashboardModal
      visible={popup === 'service'}
      onClose={onClose}
      title={tr('{{name}} - Service', { name })}
      help="aquarium.service"
      narrow
      tabs={serviceTabs(live)}
      tab={prefs.serviceTab}
      onTabChange={(serviceTab) => setPrefs({ serviceTab })}
    >
      {(tab) => serviceTab(tab, { live, settingsElements, onValueChange, setPrefs })}
    </DashboardModal>
    <DashboardModal visible={popup === 'photos'} onClose={onClose} title={tr('{{name}} - Photos', { name })} narrow>
      {live ? <PhotoGallery aquariumNodeId={live.aquarium.id} onChanged={onPhotosChanged} /> : <NoAquarium />}
    </DashboardModal>
  </>
)

export default DashboardPopups

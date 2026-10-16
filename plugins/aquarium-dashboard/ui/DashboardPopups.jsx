import React from 'react'
import { CAlert } from '@coreui/react'
import { ManualTests, ProbeCalibration } from '../../aquarium/ui/TestsAndCalibrationCard'
import DashboardModal from './DashboardModal'
import PhotoGallery from './PhotoGallery'
import AquariumProfileTab from './tabs/AquariumProfileTab'
import DevicesTab from './tabs/DevicesTab'
import ConfigurationTab from './tabs/ConfigurationTab'
import HistoryTab from './tabs/HistoryTab'
import LogsTab from './tabs/LogsTab'
import StatisticTab from './tabs/StatisticTab'

// The dashboard's popups (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5), opened
// from the cabinet: History (parameter charts, logs, statistics), Tasks
// (manual tests, probe calibration), Config (the aquarium's profile, its
// devices, gauge settings) - the
// control panel's icons - and the photo gallery (the photo block). The
// open tab of each is remembered (`prefs.<popup>Tab`).

export const HISTORY_TABS = [
  { key: 'parameters', label: 'Parameters' },
  { key: 'logs', label: 'Logs' },
  { key: 'statistic', label: 'Statistic' },
]
export const CONFIG_TABS = [
  { key: 'aquarium', label: 'Aquarium' },
  { key: 'devices', label: 'Devices' },
  { key: 'parameters', label: 'Parameters' },
]
export const TASKS_TABS = [
  { key: 'manualTests', label: 'Manual Tests' },
  { key: 'calibration', label: 'Calibration' },
]

// What needs a real aquarium (records of its own).
const NoAquarium = () => <CAlert color="info">Available for a real aquarium, not in the demo.</CAlert>

// `popup` - the open one or null; `live` - useAquariumLive's result, null
// in the demo; `elements` - what the scene shows (a demo frame
// included); `settingsElements` - the elements whose settings Config
// edits.
const DashboardPopups = ({ popup, onClose, name, prefs, setPrefs, live, elements, settingsElements, onValueChange, onPhotosChanged }) => (
  <>
    <DashboardModal
      visible={popup === 'history'}
      onClose={onClose}
      title={`${name} - History`}
      tabs={HISTORY_TABS}
      tab={prefs.historyTab}
      onTabChange={(historyTab) => setPrefs({ historyTab })}
    >
      {(tab) =>
        (tab === 'parameters' && <HistoryTab elements={elements} />) ||
        (tab === 'logs' && <LogsTab processes={live ? live.processes : undefined} />) ||
        (tab === 'statistic' && <StatisticTab live={live} />)
      }
    </DashboardModal>
    <DashboardModal
      visible={popup === 'tasks'}
      onClose={onClose}
      title={`${name} - Tasks`}
      tabs={TASKS_TABS}
      tab={prefs.tasksTab}
      onTabChange={(tasksTab) => setPrefs({ tasksTab })}
    >
      {(tab) =>
        !live ? (
          <NoAquarium />
        ) : tab === 'manualTests' ? (
          <ManualTests aquariumNodeId={live.aquarium.id} services={live.control?.metrics?.services} />
        ) : (
          <ProbeCalibration aquariumNodeId={live.aquarium.id} services={live.control?.metrics?.services} onSaved={live.refresh} />
        )
      }
    </DashboardModal>
    <DashboardModal
      visible={popup === 'config'}
      onClose={onClose}
      title={`${name} - Config`}
      tabs={CONFIG_TABS}
      tab={prefs.configTab}
      onTabChange={(configTab) => setPrefs({ configTab })}
    >
      {(tab) =>
        tab === 'aquarium' ? (
          live ? <AquariumProfileTab live={live} /> : <NoAquarium />
        ) : tab === 'devices' ? (
          live ? <DevicesTab live={live} /> : <NoAquarium />
        ) : (
          <ConfigurationTab elements={settingsElements} onValueChange={onValueChange} />
        )
      }
    </DashboardModal>
    <DashboardModal visible={popup === 'photos'} onClose={onClose} title={`${name} - Photos`}>
      {live ? <PhotoGallery aquariumNodeId={live.aquarium.id} onChanged={onPhotosChanged} /> : <NoAquarium />}
    </DashboardModal>
  </>
)

export default DashboardPopups

import React, { useEffect, useState } from 'react'
import { CBadge, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { api } from 'src/api/client'
import { useDeviceLiveState } from 'src/api/useLiveDevice'
import { channelPairs, rolesOf } from '../../aquarium-light-control/lightDevices.ts'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-simulation')

// One channel's own row - target/actual device names (fetched once,
// GET /devices/:id) with their live values overlaid (useDeviceLiveState,
// same "fetch once, then live overlay" idiom every device row in this
// app already uses - DevicesList.jsx's own DeviceRow).
const ChannelRow = ({ channel }) => {
  const [target, setTarget] = useState(null)
  const [actual, setActual] = useState(null)
  const liveTarget = useDeviceLiveState(channel.targetDeviceId)
  const liveActual = useDeviceLiveState(channel.actualDeviceId)

  useEffect(() => {
    if (channel.targetDeviceId !== undefined) {
      api.getDevice(channel.targetDeviceId).then(setTarget).catch(() => {})
    }
    if (channel.actualDeviceId !== undefined) {
      api.getDevice(channel.actualDeviceId).then(setActual).catch(() => {})
    }
  }, [channel.targetDeviceId, channel.actualDeviceId])

  const targetValue = liveTarget.value !== undefined ? liveTarget.value : target?.value
  const actualValue = liveActual.value !== undefined ? liveActual.value : actual?.value
  const converged =
    typeof targetValue === 'number' && typeof actualValue === 'number' && Math.abs(targetValue - actualValue) < 0.01
  // Device names carry their own " (target)"/" (actual)" suffix
  // (003_seed_aquarium_light.sql) - stripped here since this row already
  // has separate Target/Actual columns, so keeping it would just repeat
  // the column header in every cell.
  const channelName = (target?.name ?? actual?.name ?? '-').replace(/ \((target|actual)\)$/, '')

  return (
    <CTableRow>
      <CTableDataCell>{channelName}</CTableDataCell>
      <CTableDataCell>{typeof targetValue === 'number' ? `${targetValue.toFixed(1)}W` : '-'}</CTableDataCell>
      <CTableDataCell>{typeof actualValue === 'number' ? `${actualValue.toFixed(1)}W` : '-'}</CTableDataCell>
      <CTableDataCell>
        {/* d-flex align-items-center (AGENTS_TO_DO.md, 2026-08-30) - a
            bare CBadge alone in a cell measured ~2px below the cell's own
            (correctly middle-aligned) vertical center - the cell's own
            `vertical-align: middle` (style.scss) only centers the CELL
            itself against row-mates of different heights, not the
            badge's own baseline-anchored box within it. */}
        <div className="d-flex align-items-center">
          {typeof targetValue === 'number' && typeof actualValue === 'number' && (
            <CBadge color={converged ? 'success' : 'info'}>{converged ? t('converged') : t('ramping')}</CBadge>
          )}
        </div>
      </CTableDataCell>
    </CTableRow>
  )
}

/**
 * Simulator page panel for the "aquarium-light-simulation" process kind
 * (AGENTS_TO_DO.md, 2026-08-29 simulation, phase 1/2) - the "main
 * simulation parameters and controls" the Simulator page spec asks for:
 * ramp rate, and each channel's own live target/actual power so an
 * operator can see the ramp actually happening. No manual per-channel
 * override here - overriding the target directly (Devices page's own
 * Value tab) is how a human already tests this; overriding the
 * simulation's own OUTPUT would just fight the ramp on the very next
 * tick. On/off itself lives in the generic Actions column
 * (ProcessesTable.jsx), not duplicated here.
 */
const AquariumLightSimulationPanel = ({ process }) => {
  // the channels: the target / actual pairs by their roles on the process's node (lightDevices.ts)
  const [channels, setChannels] = useState(null)
  useEffect(() => {
    if (process.node_id == null) return
    api
      .getNode(process.node_id)
      .then((node) => setChannels(channelPairs(rolesOf(node))))
      .catch(() => setChannels([]))
  }, [process.node_id])
  if (channels === null) return <CSpinner size="sm" />
  if (channels.length === 0) return <div className="small text-body-secondary px-2 pb-3">{t('No light channel devices on this node.')}</div>

  return (
    <div className="pt-0 pb-3 px-2">
      <div className="text-body-secondary small mb-2">
        {t('Ramp rate:')} {process.config?.rampWattsPerSecond ?? 8} W/s
      </div>
      <CTable small responsive>
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell scope="col">{t('Channel')}</CTableHeaderCell>
            <CTableHeaderCell scope="col">{t('Target')}</CTableHeaderCell>
            <CTableHeaderCell scope="col">{t('Actual (simulated)')}</CTableHeaderCell>
            <CTableHeaderCell scope="col"></CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {channels.map((channel, i) => (
            <ChannelRow key={i} channel={channel} />
          ))}
        </CTableBody>
      </CTable>
    </div>
  )
}

export default AquariumLightSimulationPanel

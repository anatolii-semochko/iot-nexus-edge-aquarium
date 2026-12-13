import React, { useState } from 'react'
import {
  CButton,
  CCol,
  CFormCheck,
  CFormInput,
  CRow,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import NumericStepper from 'src/views/devices/NumericStepper'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-control')

const MAIN_CHANNEL_COUNT = 8
const EXTERNAL_CHANNEL_COUNT = 4

const defaultMainChannel = (i) => ({
  name: t('Channel {{v0}}', { v0: i + 1 }),
  color: '#adb5bd',
  isPlant: false,
  maxPowerWatts: 20,
  enabled: true,
})

const defaultExternalChannel = (i) => ({
  name: t('External {{v0}}', { v0: i + 1 }),
  color: '#adb5bd',
  warningReact: false,
  errorReact: false,
  enabled: true,
})

/**
 * "Config процесу" (Node Aquarium Light.txt, items 1-5) for the
 * "aquarium-light-control" process kind - message-group reaction (item
 * 2), 8-channel Main Light form (item 3), 4-channel External Light
 * form (item 5), and the power-check tuning group (tolerance/
 * grace/interval - AGENTS_TO_DO.md's own Q&A, all three confirmed
 * configurable with computed defaults). The Siesta toggle (former item 4)
 * was removed 2026-08-31 at the user's own request - it manipulated each
 * channel's own spectrum ratio, which turned out to be the wrong
 * approach; a future Siesta will instead be a whole-spectrum power dip
 * scenario inside the (not yet built) Time-Level template editor. The
 * per-channel `isPlant` flag (Main Channels table's own "Plant" toggle)
 * was NOT part of that removal - it stays, and is used to track how much
 * power is going to the planted substrate specifically (see
 * `plantPowerW`/`nonPlantPowerW` in process.ts's own setMetrics call).
 *
 * Staged locally exactly like nexus-edge core's own WeatherZonesSection/
 * AnnunciatorSlotsSection (both registered into processTypeRegistry.js's
 * own processSettingsSections) - `extraConfigRef` here holds an OBJECT of
 * several top-level config fields at once (not one, like those two) -
 * registered below via `registerSettingsSection('aquarium-light-control',
 * AquariumLightControlSettingsSection, '*')` for exactly that reason -
 * see processTypeRegistry.js's own doc comment on what `'*'` means to
 * ProcessSettingsModal.jsx's handleSave.
 *
 * `settingsTabs` (AGENTS_TO_DO.md 2026-08-25 "cosmetic improvements") -
 * this form had grown into one long flat scroll; ProcessSettingsModal.jsx
 * reads this static property to split its popup into a "System" tab (its
 * own Tabs/Message Casting Groups, unchanged) plus "Configuration"/
 * "Messages"/"Main Channels"/"External Channels" here, passing which one
 * is active via `activeSettingsTab` (the label lowercased) - this
 * component stays mounted across every tab (including System) so `state`
 * survives the round-trip, only choosing which quarter of its own JSX to
 * render.
 */
const AquariumLightControlSettingsSection = ({ process, groups, extraConfigRef, activeSettingsTab }) => {
  const [state, setState] = useState(() => ({
    // `messageGroupIds` (2026-08-25, multi-select) - was a single
    // `messageGroupId`; an already-saved single value migrates into a
    // one-element array on load, no separate backfill needed.
    messageGroupIds:
      process.config.messageGroupIds ??
      (process.config.messageGroupId != null ? [process.config.messageGroupId] : []),
    powerTolerancePercent: process.config.powerTolerancePercent ?? 5,
    powerErrorGraceSeconds: process.config.powerErrorGraceSeconds ?? 5,
    powerCheckIntervalSeconds: process.config.powerCheckIntervalSeconds ?? 5,
    buttonIdleTimeoutMinutes: process.config.buttonIdleTimeoutMinutes ?? 5,
    mainChannels:
      process.config.mainChannels ??
      Array.from({ length: MAIN_CHANNEL_COUNT }, (_, i) => defaultMainChannel(i)),
    externalChannels:
      process.config.externalChannels ??
      Array.from({ length: EXTERNAL_CHANNEL_COUNT }, (_, i) => defaultExternalChannel(i)),
  }))

  const update = (patch) => {
    const next = { ...state, ...patch }
    setState(next)
    extraConfigRef.current = next
  }

  const toggleMessageGroup = (id) => {
    const next = state.messageGroupIds.includes(id)
      ? state.messageGroupIds.filter((existing) => existing !== id)
      : [...state.messageGroupIds, id]
    update({ messageGroupIds: next })
  }

  const updateMainChannel = (i, patch) => {
    const next = state.mainChannels.map((c, idx) => (idx === i ? { ...c, ...patch } : c))
    update({ mainChannels: next })
  }

  const updateExternalChannel = (i, patch) => {
    const next = state.externalChannels.map((c, idx) => (idx === i ? { ...c, ...patch } : c))
    update({ externalChannels: next })
  }

  return (
    <div className="mb-3">
      {activeSettingsTab === 'configuration' && (
        <>
          <div className="mb-3">
            <div className="text-body-secondary small mb-1">{t('Power check tuning')}</div>
            <CRow className="g-3">
              <CCol xs="auto">
                <div className="text-body-secondary small">{t('Tolerance %')}</div>
                <NumericStepper
                  value={state.powerTolerancePercent}
                  step={1}
                  min={0}
                  max={100}
                  editable
                  onCommit={(v) => update({ powerTolerancePercent: v })}
                />
              </CCol>
              <CCol xs="auto">
                <div className="text-body-secondary small">{t('Error grace (s)')}</div>
                <NumericStepper
                  value={state.powerErrorGraceSeconds}
                  step={1}
                  min={0}
                  editable
                  onCommit={(v) => update({ powerErrorGraceSeconds: v })}
                />
              </CCol>
              <CCol xs="auto">
                <div className="text-body-secondary small">{t('Check interval (s)')}</div>
                <NumericStepper
                  value={state.powerCheckIntervalSeconds}
                  step={1}
                  min={1}
                  editable
                  onCommit={(v) => update({ powerCheckIntervalSeconds: v })}
                />
              </CCol>
              <CCol xs="auto">
                <div className="text-body-secondary small">{t('Button idle timeout (min)')}</div>
                <NumericStepper
                  value={state.buttonIdleTimeoutMinutes}
                  step={1}
                  min={1}
                  editable
                  onCommit={(v) => update({ buttonIdleTimeoutMinutes: v })}
                />
              </CCol>
            </CRow>
          </div>
        </>
      )}

      {activeSettingsTab === 'messages' && (
        <div className="mb-3">
          <div className="text-body-secondary small mb-2">
            {t('React to message group (Warnings/Errors)')}
          </div>
          {groups.length === 0 ? (
            <div className="text-body-secondary">{t('Nothing here yet - add some in Settings.')}</div>
          ) : (
            groups.map((group) => (
              <CFormCheck
                key={group.id}
                id={`aquarium-light-control-message-group-${group.id}`}
                label={group.name}
                checked={state.messageGroupIds.includes(group.id)}
                onChange={() => toggleMessageGroup(group.id)}
              />
            ))
          )}
        </div>
      )}

      {activeSettingsTab === 'main channels' && (
        <CTable hover responsive small>
          <CTableHead>
            <CTableRow>
              <CTableHeaderCell></CTableHeaderCell>
              <CTableHeaderCell>{t('Name')}</CTableHeaderCell>
              <CTableHeaderCell>{t('Color')}</CTableHeaderCell>
              <CTableHeaderCell></CTableHeaderCell>
              <CTableHeaderCell>{t('Max power')}</CTableHeaderCell>
            </CTableRow>
          </CTableHead>
          <CTableBody>
            {state.mainChannels.map((channel, i) => (
              <CTableRow key={i}>
                <CTableDataCell>
                  <CFormCheck
                    aria-label={t('Enabled')}
                    checked={channel.enabled}
                    onChange={(e) => updateMainChannel(i, { enabled: e.target.checked })}
                  />
                </CTableDataCell>
                <CTableDataCell>
                  <CFormInput
                    size="sm"
                    value={channel.name}
                    disabled={!channel.enabled}
                    onChange={(e) => updateMainChannel(i, { name: e.target.value })}
                  />
                </CTableDataCell>
                <CTableDataCell>
                  <CFormInput
                    type="color"
                    size="sm"
                    style={{ width: '3rem', padding: '0.15rem' }}
                    value={channel.color}
                    disabled={!channel.enabled}
                    onChange={(e) => updateMainChannel(i, { color: e.target.value })}
                  />
                </CTableDataCell>
                <CTableDataCell>
                  <CButton
                    size="sm"
                    color={channel.isPlant ? 'warning' : 'secondary'}
                    variant={channel.isPlant ? undefined : 'ghost'}
                    disabled={!channel.enabled}
                    onClick={() => updateMainChannel(i, { isPlant: !channel.isPlant })}
                  >
                    {t('Plant')}
                  </CButton>
                </CTableDataCell>
                <CTableDataCell>
                  <NumericStepper
                    value={channel.maxPowerWatts}
                    step={0.5}
                    min={0}
                    editable
                    disabled={!channel.enabled}
                    onCommit={(v) => updateMainChannel(i, { maxPowerWatts: v })}
                  />
                </CTableDataCell>
              </CTableRow>
            ))}
          </CTableBody>
        </CTable>
      )}

      {activeSettingsTab === 'external channels' && (
        <>
          {state.externalChannels.map((channel, i) => (
            <CRow key={i} className="align-items-center g-2 mb-2">
              <CCol xs="auto">
                <CFormCheck
                  aria-label={t('Enabled')}
                  checked={channel.enabled}
                  onChange={(e) => updateExternalChannel(i, { enabled: e.target.checked })}
                />
              </CCol>
              <CCol xs="2">
                <CFormInput
                  size="sm"
                  value={channel.name}
                  disabled={!channel.enabled}
                  onChange={(e) => updateExternalChannel(i, { name: e.target.value })}
                />
              </CCol>
              <CCol xs="auto">
                <CFormInput
                  type="color"
                  size="sm"
                  style={{ width: '3rem', padding: '0.15rem' }}
                  value={channel.color}
                  disabled={!channel.enabled}
                  onChange={(e) => updateExternalChannel(i, { color: e.target.value })}
                />
              </CCol>
              <CCol xs="auto">
                <CFormCheck
                  label={t('Warning React')}
                  checked={channel.warningReact}
                  disabled={!channel.enabled}
                  onChange={(e) => updateExternalChannel(i, { warningReact: e.target.checked })}
                />
              </CCol>
              <CCol xs="auto">
                <CFormCheck
                  label={t('Error React')}
                  checked={channel.errorReact}
                  disabled={!channel.enabled}
                  onChange={(e) => updateExternalChannel(i, { errorReact: e.target.checked })}
                />
              </CCol>
            </CRow>
          ))}
        </>
      )}
    </div>
  )
}

// Read by core's ProcessSettingsModal.jsx (section on "Settings tabs" in
// its own doc comment) to split its popup into System/Configuration/
// Messages/Main Channels/External Channels instead of one flat scroll.
AquariumLightControlSettingsSection.settingsTabs = [
  t('Configuration'),
  t('Messages'),
  t('Main Channels'),
  t('External Channels'),
]

export default AquariumLightControlSettingsSection

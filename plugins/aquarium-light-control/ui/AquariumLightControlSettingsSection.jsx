import React, { useState } from 'react'
import { CCol, CFormCheck, CFormInput, CFormSelect, CRow } from '@coreui/react'
import NumericStepper from 'src/views/devices/NumericStepper'

const MAIN_CHANNEL_COUNT = 8
const EXTERNAL_CHANNEL_COUNT = 4

const defaultMainChannel = (i) => ({
  name: `Channel ${i + 1}`,
  color: '#adb5bd',
  isPlant: false,
  maxPowerWatts: 20,
  enabled: true,
})

const defaultExternalChannel = (i) => ({
  name: `External ${i + 1}`,
  color: '#adb5bd',
  warningReact: false,
  errorReact: false,
  enabled: true,
})

/**
 * "Config процесу" (Node Aquarium Light.txt, items 1-5) for the
 * "aquarium-light-control" process kind - message-group reaction (item
 * 2), 8-channel main lighting form (item 3), Siesta toggle (item 4,
 * visible only when at least one main channel has `isPlant` set - the
 * spec's own "видимий, якщо є канали Plant"), 4-channel external
 * lighting form (item 5), and the power-check tuning group (tolerance/
 * grace/interval - AGENTS_TO_DO.md's own Q&A, all three confirmed
 * configurable with computed defaults).
 *
 * Staged locally exactly like nexus-edge core's own WeatherZonesSection/
 * AnnunciatorSlotsSection (both registered into processTypeRegistry.js's
 * own processSettingsSections) - `extraConfigRef` here holds an OBJECT of
 * several top-level config fields at once (not one, like those two) -
 * registered below via `registerSettingsSection('aquarium-light-control',
 * AquariumLightControlSettingsSection, '*')` for exactly that reason -
 * see processTypeRegistry.js's own doc comment on what `'*'` means to
 * ProcessSettingsModal.jsx's handleSave.
 */
const AquariumLightControlSettingsSection = ({ process, groups, extraConfigRef }) => {
  const [state, setState] = useState(() => ({
    messageGroupId: process.config.messageGroupId ?? null,
    siestaEnabled: process.config.siestaEnabled ?? false,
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

  const updateMainChannel = (i, patch) => {
    const next = state.mainChannels.map((c, idx) => (idx === i ? { ...c, ...patch } : c))
    update({ mainChannels: next })
  }

  const updateExternalChannel = (i, patch) => {
    const next = state.externalChannels.map((c, idx) => (idx === i ? { ...c, ...patch } : c))
    update({ externalChannels: next })
  }

  const hasPlantChannel = state.mainChannels.some((c) => c.isPlant)

  return (
    <div className="mb-3">
      <div className="text-body-secondary small mb-2">Aquarium lighting</div>

      <div className="mb-3">
        <div className="text-body-secondary small">React to message group (Warnings/Errors)</div>
        <CFormSelect
          size="sm"
          value={state.messageGroupId ?? ''}
          onChange={(e) =>
            update({ messageGroupId: e.target.value === '' ? null : Number(e.target.value) })
          }
        >
          <option value="">Not bound</option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </CFormSelect>
      </div>

      <div className="mb-3">
        <div className="text-body-secondary small mb-1">Power check tuning</div>
        <CRow className="g-3">
          <CCol xs="auto">
            <div className="text-body-secondary small">Tolerance %</div>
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
            <div className="text-body-secondary small">Error grace (s)</div>
            <NumericStepper
              value={state.powerErrorGraceSeconds}
              step={1}
              min={0}
              editable
              onCommit={(v) => update({ powerErrorGraceSeconds: v })}
            />
          </CCol>
          <CCol xs="auto">
            <div className="text-body-secondary small">Check interval (s)</div>
            <NumericStepper
              value={state.powerCheckIntervalSeconds}
              step={1}
              min={1}
              editable
              onCommit={(v) => update({ powerCheckIntervalSeconds: v })}
            />
          </CCol>
          <CCol xs="auto">
            <div className="text-body-secondary small">Button idle timeout (min)</div>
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

      {hasPlantChannel && (
        <CFormCheck
          className="mb-3"
          label="Siesta"
          checked={state.siestaEnabled}
          onChange={(e) => update({ siestaEnabled: e.target.checked })}
        />
      )}

      <div className="text-body-secondary small mb-1">Main channels (Watts)</div>
      {state.mainChannels.map((channel, i) => (
        <CRow key={i} className="align-items-center g-2 mb-2">
          <CCol xs="2">
            <CFormInput
              size="sm"
              value={channel.name}
              onChange={(e) => updateMainChannel(i, { name: e.target.value })}
            />
          </CCol>
          <CCol xs="auto">
            <CFormInput
              type="color"
              size="sm"
              style={{ width: '3rem', padding: '0.15rem' }}
              value={channel.color}
              onChange={(e) => updateMainChannel(i, { color: e.target.value })}
            />
          </CCol>
          <CCol xs="auto">
            <CFormCheck
              label="Plant"
              checked={channel.isPlant}
              onChange={(e) => updateMainChannel(i, { isPlant: e.target.checked })}
            />
          </CCol>
          <CCol xs="auto">
            <div className="text-body-secondary small">Max power</div>
            <NumericStepper
              value={channel.maxPowerWatts}
              step={0.5}
              min={0}
              editable
              onCommit={(v) => updateMainChannel(i, { maxPowerWatts: v })}
            />
          </CCol>
          <CCol xs="auto">
            <CFormCheck
              label="Enabled"
              checked={channel.enabled}
              onChange={(e) => updateMainChannel(i, { enabled: e.target.checked })}
            />
          </CCol>
        </CRow>
      ))}

      <div className="text-body-secondary small mb-1 mt-3">External (design) channels</div>
      {state.externalChannels.map((channel, i) => (
        <CRow key={i} className="align-items-center g-2 mb-2">
          <CCol xs="2">
            <CFormInput
              size="sm"
              value={channel.name}
              onChange={(e) => updateExternalChannel(i, { name: e.target.value })}
            />
          </CCol>
          <CCol xs="auto">
            <CFormInput
              type="color"
              size="sm"
              style={{ width: '3rem', padding: '0.15rem' }}
              value={channel.color}
              onChange={(e) => updateExternalChannel(i, { color: e.target.value })}
            />
          </CCol>
          <CCol xs="auto">
            <CFormCheck
              label="Warning React"
              checked={channel.warningReact}
              onChange={(e) => updateExternalChannel(i, { warningReact: e.target.checked })}
            />
          </CCol>
          <CCol xs="auto">
            <CFormCheck
              label="Error React"
              checked={channel.errorReact}
              onChange={(e) => updateExternalChannel(i, { errorReact: e.target.checked })}
            />
          </CCol>
          <CCol xs="auto">
            <CFormCheck
              label="Enabled"
              checked={channel.enabled}
              onChange={(e) => updateExternalChannel(i, { enabled: e.target.checked })}
            />
          </CCol>
        </CRow>
      ))}
    </div>
  )
}

export default AquariumLightControlSettingsSection

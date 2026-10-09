import React, { useState } from 'react'
import { CCol, CFormCheck, CFormInput, CRow, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { withDosingDefaults } from '../dosingConfig.ts'
import { NumberField, SelectField, SignalingField } from './fields'

/**
 * Settings section of "aquarium-nutrient-dosing" (AGENTS_TO_DO.md
 * 2026-10-09). Stages several top-level config fields ('*'); defaults
 * from ../dosingConfig.ts. Pairs (current band, check thresholds) are
 * validated - an invalid pair is not staged.
 */

const TABS = ['Channels', 'Checks & Calibration', 'Signaling']

const DosingSettingsSection = ({ process, groups, extraConfigRef, activeSettingsTab }) => {
  const [state, setState] = useState(() => ({ ...withDosingDefaults(process.config ?? {}), messageGroupIds: process.config?.messageGroupIds ?? [] }))
  const [drafts, setDrafts] = useState(() => ({ current: { ...state.current }, check: { ...state.check } }))
  const stage = (next) => {
    setState(next)
    extraConfigRef.current = next
  }
  const patch = (section, changes) => stage({ ...state, [section]: { ...state[section], ...changes } })
  const patchChannel = (i, changes) => stage({ ...state, channels: state.channels.map((c, j) => (j === i ? { ...c, ...changes } : c)) })
  const currentValid = (c) => c.minMa !== null && c.maxMa !== null && c.minMa < c.maxMa
  const checkValid = (c) => c.warnPercent !== null && c.errorPercent !== null && c.warnPercent < c.errorPercent
  const editDraft = (key, changes, valid) => {
    const next = { ...drafts[key], ...changes }
    setDrafts({ ...drafts, [key]: next })
    if (valid(next)) patch(key, next)
  }
  const tab = activeSettingsTab

  return (
    <>
      {tab === 'channels' && (
        <CRow className="g-3">
          <CCol md={7}>
            <CTable small className="align-middle">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell>On</CTableHeaderCell>
                  <CTableHeaderCell>Name</CTableHeaderCell>
                  <CTableHeaderCell>Daily, ml</CTableHeaderCell>
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {state.channels.map((c, i) => (
                  <CTableRow key={i}>
                    <CTableDataCell>
                      <CFormCheck checked={c.enabled} onChange={(e) => patchChannel(i, { enabled: e.target.checked })} />
                    </CTableDataCell>
                    <CTableDataCell>
                      <CFormInput size="sm" value={c.name} placeholder={`Channel ${i + 1}`} onChange={(e) => patchChannel(i, { name: e.target.value })} />
                    </CTableDataCell>
                    <CTableDataCell>
                      <CFormInput size="sm" type="number" min={0} step="any" style={{ width: '6rem' }} value={c.dailyMl ?? ''} onChange={(e) => patchChannel(i, { dailyMl: e.target.value === '' ? 0 : Number(e.target.value) })} />
                    </CTableDataCell>
                  </CTableRow>
                ))}
              </CTableBody>
            </CTable>
          </CCol>
          <CCol md={5}>
            <h6>Once a day, before photosynthesis</h6>
            <SelectField
              label="Dose time"
              value={state.timing.mode}
              onChange={(v) => patch('timing', { mode: v })}
              options={[
                ['schedule', 'At a set time'],
                ['beforeLight', 'Automatically before the light comes on (needs a light)'],
              ]}
            />
            {state.timing.mode === 'schedule' ? (
              <div className="mb-2">
                <div className="small mb-1">Time</div>
                <CFormInput size="sm" type="time" value={state.timing.time} onChange={(e) => patch('timing', { time: e.target.value })} />
              </div>
            ) : (
              <NumberField label="Before the light comes on" unit="min" value={state.timing.beforeLightMin} onChange={(v) => patch('timing', { beforeLightMin: v })} />
            )}
            <NumberField label="Pause between channels" unit="s" value={state.pauseSeconds} onChange={(v) => stage({ ...state, pauseSeconds: v })} help="Channels are dosed one after another (e.g. Fe and P never together)." />
          </CCol>
        </CRow>
      )}

      {tab === 'checks & calibration' && (
        <CRow className="g-3">
          <CCol md={6}>
            <h6>Daily level check (since the last refill)</h6>
            <NumberField label="Warning (once) beyond" unit="%" value={drafts.check.warnPercent} invalid={!checkValid(drafts.check)} onChange={(v) => editDraft('check', { warnPercent: v }, checkValid)} />
            <NumberField label="Error (daily) beyond" unit="%" value={drafts.check.errorPercent} invalid={!checkValid(drafts.check)} help={checkValid(drafts.check) ? null : 'Warning must be lower than error - not saved'} onChange={(v) => editDraft('check', { errorPercent: v }, checkValid)} />
            <NumberField label="Checked after dispensing at least" unit="ml" value={state.check.minDispensedMl} onChange={(v) => patch('check', { minDispensedMl: v })} />
            <NumberField label="Refill reminder below" unit="% of the bottle" value={state.reserve.warnPercent} onChange={(v) => patch('reserve', { warnPercent: v })} />
          </CCol>
          <CCol md={6}>
            <h6>Pump current while dosing</h6>
            <NumberField label="Minimum (below = dry run / no pump)" unit="mA" value={drafts.current.minMa} invalid={!currentValid(drafts.current)} onChange={(v) => editDraft('current', { minMa: v }, currentValid)} />
            <NumberField label="Maximum (above = jammed / blocked hose)" unit="mA" value={drafts.current.maxMa} invalid={!currentValid(drafts.current)} help={currentValid(drafts.current) ? null : 'Minimum must be lower than maximum - not saved'} onChange={(v) => editDraft('current', { maxMa: v }, currentValid)} />
            <h6 className="mt-3">Calibration</h6>
            <NumberField label="Level calibration portion" unit="ml" min={1} value={state.levelCalibration.portionMl} onChange={(v) => patch('levelCalibration', { portionMl: v })} />
            <NumberField label="Pump calibration pulse" unit="s" placeholder="30" value={state.pumpCalibration.pulseSeconds} onChange={(v) => patch('pumpCalibration', { pulseSeconds: v })} />
            <NumberField label="Pause between pulses" unit="s" placeholder="10" value={state.pumpCalibration.pauseSeconds} onChange={(v) => patch('pumpCalibration', { pauseSeconds: v })} />
          </CCol>
        </CRow>
      )}
      {tab === 'signaling' && (
        <SignalingField groups={groups} value={state.messageGroupIds} onChange={(v) => stage({ ...state, messageGroupIds: v })} />
      )}
    </>
  )
}

DosingSettingsSection.settingsTabs = TABS

export default DosingSettingsSection

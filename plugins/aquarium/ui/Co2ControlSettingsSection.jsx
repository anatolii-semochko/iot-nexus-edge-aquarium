import React, { useState } from 'react'
import { CCol, CRow } from '@coreui/react'
import { withCo2Defaults } from '../co2Config.ts'
import { NumberField, SelectField, SignalingField, SwitchField, WindowsField } from './fields'

/**
 * Settings popup section of "aquarium-co2-control" (AGENTS_TO_DO.md
 * 2026-10-09). Stages several top-level config fields ('*'). Defaults
 * from ../co2Config.ts (shared with the process). Paired limits are
 * validated - an invalid pair is shown red and not staged.
 */

const TABS = ['Control', 'Safety & Bubbles', 'Signaling']

const MODES = [
  ['phDrop', 'pH drop from the morning baseline (recommended)'],
  ['ph', 'pH target'],
  ['co2', 'CO2 target, mg/L (via the latest KH test)'],
  ['schedule', 'Schedule only (whole window)'],
]

const Co2ControlSettingsSection = ({ process, groups, extraConfigRef, activeSettingsTab }) => {
  const [state, setState] = useState(() => ({ ...withCo2Defaults(process.config ?? {}), messageGroupIds: process.config?.messageGroupIds ?? [] }))
  const [drafts, setDrafts] = useState(() => ({
    ph: { ...state.ph },
    warn: { min: state.bubbles.warnMin, max: state.bubbles.warnMax },
    err: { min: state.bubbles.errMin, max: state.bubbles.errMax },
  }))
  const stage = (next) => {
    setState(next)
    extraConfigRef.current = next
  }
  const patch = (section, changes) => stage({ ...state, [section]: { ...state[section], ...changes } })

  const phValid = (p) => p.closeBelow !== null && p.openAbove !== null && p.closeBelow < p.openAbove
  const bandValid = (b) => b.min !== null && b.max !== null && b.min < b.max
  const bubblesValid = (w, e) => bandValid(w) && bandValid(e) && e.min <= w.min && w.max <= e.max
  const editPh = (changes) => {
    const next = { ...drafts.ph, ...changes }
    setDrafts({ ...drafts, ph: next })
    if (phValid(next)) patch('ph', next)
  }
  const editBand = (key, changes) => {
    const next = { ...drafts, [key]: { ...drafts[key], ...changes } }
    setDrafts(next)
    if (bubblesValid(next.warn, next.err)) {
      patch('bubbles', { warnMin: next.warn.min, warnMax: next.warn.max, errMin: next.err.min, errMax: next.err.max })
    }
  }
  const bubblesOk = bubblesValid(drafts.warn, drafts.err)
  const tab = activeSettingsTab

  return (
    <>
      {tab === 'control' && (
        <CRow className="g-3">
          <CCol md={6}>
            <SelectField label="Mode" value={state.mode} onChange={(v) => stage({ ...state, mode: v })} options={MODES} />
            {state.mode === 'phDrop' && (
              <>
                <NumberField label="Drop below the baseline pH" unit="pH" step={0.05} value={state.phDrop.drop} onChange={(v) => patch('phDrop', { drop: v })} help="1.0 is about 30 mg/L CO2. The baseline is measured every morning before the window opens." />
                <NumberField label="Hysteresis" unit="+/- pH" step={0.01} value={state.phDrop.hysteresis} onChange={(v) => patch('phDrop', { hysteresis: v })} />
              </>
            )}
            {state.mode === 'ph' && (
              <>
                <NumberField label="Open above" unit="pH" step={0.01} value={drafts.ph.openAbove} invalid={!phValid(drafts.ph)} onChange={(v) => editPh({ openAbove: v })} />
                <NumberField
                  label="Close below"
                  unit="pH"
                  step={0.01}
                  value={drafts.ph.closeBelow}
                  invalid={!phValid(drafts.ph)}
                  help={phValid(drafts.ph) ? null : '"Close below" must be lower than "Open above" - not saved'}
                  onChange={(v) => editPh({ closeBelow: v })}
                />
              </>
            )}
            {state.mode === 'co2' && (
              <>
                <NumberField label="Target CO2" unit="mg/L" value={state.co2.targetMgL} onChange={(v) => patch('co2', { targetMgL: v })} />
                <NumberField label="Hysteresis" unit="+/- pH" step={0.01} value={state.co2.hysteresis} onChange={(v) => patch('co2', { hysteresis: v })} />
                <NumberField label="KH when no test is recorded" unit="dKH" step={0.5} value={state.co2.khFallback} onChange={(v) => patch('co2', { khFallback: v })} />
              </>
            )}
            <div className="small text-body-secondary">A failed pH sensor switches to the schedule (whole window).</div>
          </CCol>
          <CCol md={6}>
            <h6>CO2 window - never in the dark</h6>
            <NumberField label="Start before the light comes on" unit="min" value={state.window.startBeforeLightMin} onChange={(v) => patch('window', { startBeforeLightMin: v })} />
            <NumberField label="Stop before the light goes off" unit="min" value={state.window.stopBeforeLightEndMin} onChange={(v) => patch('window', { stopBeforeLightEndMin: v })} />
            <WindowsField label="Schedule (used when no light is attached)" windows={state.window.schedule} onChange={(v) => patch('window', { schedule: v })} max={2} />
          </CCol>
        </CRow>
      )}

      {tab === 'safety & bubbles' && (
        <CRow className="g-3">
          <CCol md={6}>
            <h6>Fish safety - CO2 closes</h6>
            <NumberField label="pH below" unit="pH" step={0.05} value={state.safety.phMin} onChange={(v) => patch('safety', { phMin: v })} />
            <NumberField label="O2 below (with a Water Quality module)" unit="%" value={state.safety.o2Min} onChange={(v) => patch('safety', { o2Min: v })} />
            <SwitchField label="No circulation flow" checked={state.safety.stopOnNoFlow} onChange={(v) => patch('safety', { stopOnNoFlow: v })} />
            <SwitchField label="Low water level" checked={state.safety.stopOnLowLevel} onChange={(v) => patch('safety', { stopOnLowLevel: v })} />
            <h6 className="mt-3">Storage</h6>
            <NumberField label="Warning below" unit="%" value={state.storage.warnPercent} onChange={(v) => patch('storage', { warnPercent: v })} />
            <NumberField label="Error below" unit="%" value={state.storage.errorPercent} onChange={(v) => patch('storage', { errorPercent: v })} />
            <NumberField label="Days-left trend over" unit="days" min={1} value={state.storage.trendDays} onChange={(v) => patch('storage', { trendDays: v })} />
          </CCol>
          <CCol md={6}>
            <h6>Bubbles per minute with the valve open</h6>
            <CRow className="g-2">
              <CCol xs={6}>
                <NumberField label="Warning from" value={drafts.warn.min} invalid={!bubblesOk} onChange={(v) => editBand('warn', { min: v })} />
              </CCol>
              <CCol xs={6}>
                <NumberField label="Warning to" value={drafts.warn.max} invalid={!bubblesOk} onChange={(v) => editBand('warn', { max: v })} />
              </CCol>
              <CCol xs={6}>
                <NumberField label="Error from" value={drafts.err.min} invalid={!bubblesOk} onChange={(v) => editBand('err', { min: v })} />
              </CCol>
              <CCol xs={6}>
                <NumberField label="Error to" value={drafts.err.max} invalid={!bubblesOk} onChange={(v) => editBand('err', { max: v })} />
              </CCol>
            </CRow>
            {!bubblesOk && <div className="small text-danger mb-2">The error band must contain the warning band - not saved</div>}
            <NumberField label="Checked after the valve settles" unit="s" value={state.bubbles.settleSeconds} onChange={(v) => patch('bubbles', { settleSeconds: v })} help="Bubbles follow the valve with inertia. With the valve closed, any bubbles after this time = the valve leaks." />
            <NumberField label="Valve lease" unit="s" min={10} value={state.leaseSeconds} onChange={(v) => stage({ ...state, leaseSeconds: v })} help="The node closes the valve by itself if the lease isn't renewed (lost orchestrator)." />
          </CCol>
        </CRow>
      )}
      {tab === 'signaling' && (
        <SignalingField groups={groups} value={state.messageGroupIds} onChange={(v) => stage({ ...state, messageGroupIds: v })} />
      )}
    </>
  )
}

Co2ControlSettingsSection.settingsTabs = TABS

export default Co2ControlSettingsSection

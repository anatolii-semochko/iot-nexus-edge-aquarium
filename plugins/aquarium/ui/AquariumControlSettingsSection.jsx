import React, { useState } from 'react'
import { CCol, CFormInput, CRow, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { DEFAULT_EQUIPMENT, DEFAULT_BIOLOGY } from '../model.ts'
import { withControlDefaults } from '../controlConfig.ts'
import { NumberField, SelectField, SignalingField, SwitchField, TextField, TimesField, WindowsField } from './fields'

/**
 * Settings popup section of the "aquarium-control" process kind
 * (AGENTS_TO_DO.md 2026-10-09). Stages several top-level config fields
 * at once ('*' in register.js) - equipment, biology, heater, pump,
 * aeration, uv, treatment, waterChange, optionalFilter, lowLevel,
 * cartridge. Defaults come from ../controlConfig.ts, the same module the
 * process merges with, so an unset field shows what the process uses.
 *
 * Paired limits (heater on/off, O2 on/off) are validated here: an
 * invalid pair is shown red and NOT staged - the last valid pair stays.
 */

const TABS = ['Equipment', 'Biology', 'Heater & Pump', 'Aeration & UV', 'Water change', 'Level & Filter', 'Signaling']

const AquariumControlSettingsSection = ({ process, groups, extraConfigRef, activeSettingsTab }) => {
  const [state, setState] = useState(() => {
    const merged = withControlDefaults(process.config ?? {})
    return {
      ...merged,
      equipment: { ...DEFAULT_EQUIPMENT, ...(process.config?.equipment ?? {}) },
      // Biology stays sparse - an empty field means "simulation default" (T8)
      biology: { ...(process.config?.biology ?? {}) },
      messageGroupIds: process.config?.messageGroupIds ?? [],
    }
  })
  const [draftPairs, setDraftPairs] = useState({
    heater: { onBelow: state.heater.onBelow, offAbove: state.heater.offAbove },
    o2: { onBelow: state.aeration.o2OnBelow, offAbove: state.aeration.o2OffAbove },
  })

  const stage = (next) => {
    setState(next)
    extraConfigRef.current = next
  }
  const patch = (section, changes) => stage({ ...state, [section]: { ...state[section], ...changes } })
  const patchCartridge = (i, changes) => patch('cartridge', { list: state.cartridge.list.map((c, j) => (j === i ? { ...c, ...changes } : c)) })

  const pairValid = (p) => p.onBelow !== null && p.offAbove !== null && p.onBelow < p.offAbove
  const editPair = (key, changes) => {
    const next = { ...draftPairs[key], ...changes }
    setDraftPairs({ ...draftPairs, [key]: next })
    if (!pairValid(next)) return
    if (key === 'heater') patch('heater', { onBelow: next.onBelow, offAbove: next.offAbove })
    else patch('aeration', { o2OnBelow: next.onBelow, o2OffAbove: next.offAbove })
  }

  const tab = activeSettingsTab
  const eq = state.equipment
  const bio = state.biology
  const dosePerSlot =
    (eq.volumeL * (state.waterChange.dailyPercent ?? 0)) / 100 / Math.max(1, state.waterChange.times.length)

  return (
    <>
      {tab === 'equipment' && (
        <CRow className="g-3">
          <CCol md={6}>
            <NumberField label="Water volume" unit="L" value={eq.volumeL} onChange={(v) => patch('equipment', { volumeL: v })} />
            <NumberField label="Water surface length" unit="cm" value={eq.surfaceLengthCm} onChange={(v) => patch('equipment', { surfaceLengthCm: v })} />
            <NumberField label="Water surface width" unit="cm" value={eq.surfaceWidthCm} onChange={(v) => patch('equipment', { surfaceWidthCm: v })} />
            <NumberField label="Water depth to the substrate" unit="cm" value={eq.waterDepthCm} onChange={(v) => patch('equipment', { waterDepthCm: v })} />
            <NumberField label="Heater power" unit="W" value={eq.heaterWatts} onChange={(v) => patch('equipment', { heaterWatts: v })} />
            <NumberField label="Circulation pump, max flow" unit="L/h" value={eq.pumpMaxLph} onChange={(v) => patch('equipment', { pumpMaxLph: v })} />
          </CCol>
          <CCol md={6}>
            <NumberField label="CO2 storage volume (cylinders)" unit="L" value={eq.co2StorageL} onChange={(v) => patch('equipment', { co2StorageL: v })} />
            <NumberField label="CO2 storage pressure = 100 %" unit="bar" value={eq.co2FullBar} onChange={(v) => patch('equipment', { co2FullBar: v })} />
            <NumberField label="CO2 storage pressure = 0 % (minimum that still pushes bubbles)" unit="bar" value={eq.co2MinBar} onChange={(v) => patch('equipment', { co2MinBar: v })} />
            <NumberField label="Fertilizer bottle volume" unit="ml" min={1} max={100000} value={eq.bottleMl} onChange={(v) => patch('equipment', { bottleMl: v })} />
            <NumberField label="Circulation pump power at 100 %" unit="W" value={eq.pumpWatts} onChange={(v) => patch('equipment', { pumpWatts: v })} />
            <NumberField label="Air compressor power" unit="W" value={eq.aeratorWatts} onChange={(v) => patch('equipment', { aeratorWatts: v })} />
            <NumberField label="UV sterilizer power" unit="W" value={eq.uvWatts} onChange={(v) => patch('equipment', { uvWatts: v })} />
          </CCol>
        </CRow>
      )}

      {tab === 'biology' && (
        <>
          <div className="small text-body-secondary mb-3">
            Optional - for statistics, analysis and the simulation. Empty fields use simulation defaults.
          </div>
          <CRow className="g-3">
            <CCol md={6}>
              <NumberField
                label="Plants (0 = none, 100 = densest planted tank - estimate by eye)"
                unit="%"
                min={0}
                max={100}
                value={bio.plantsPercent}
                placeholder={String(DEFAULT_BIOLOGY.plantsPercent)}
                onChange={(v) => patch('biology', { plantsPercent: v })}
              />
              <NumberField label="Biofilter media volume" unit="L" value={bio.biofilterL} placeholder={String(DEFAULT_BIOLOGY.biofilterL)} onChange={(v) => patch('biology', { biofilterL: v })} />
            </CCol>
            <CCol md={6}>
              <NumberField label="Small fish (up to ~3 cm)" unit="pcs" value={bio.fishSmall} placeholder={String(DEFAULT_BIOLOGY.fishSmall)} onChange={(v) => patch('biology', { fishSmall: v })} />
              <NumberField label="Medium fish (~3-8 cm)" unit="pcs" value={bio.fishMedium} placeholder={String(DEFAULT_BIOLOGY.fishMedium)} onChange={(v) => patch('biology', { fishMedium: v })} />
              <NumberField label="Large fish (over ~8 cm)" unit="pcs" value={bio.fishLarge} placeholder={String(DEFAULT_BIOLOGY.fishLarge)} onChange={(v) => patch('biology', { fishLarge: v })} />
            </CCol>
          </CRow>
        </>
      )}

      {tab === 'heater & pump' && (
        <CRow className="g-3">
          <CCol md={6}>
            <h6>Heater</h6>
            <NumberField
              label="On below"
              unit="C"
              value={draftPairs.heater.onBelow}
              invalid={!pairValid(draftPairs.heater)}
              onChange={(v) => editPair('heater', { onBelow: v })}
            />
            <NumberField
              label="Off above"
              unit="C"
              value={draftPairs.heater.offAbove}
              invalid={!pairValid(draftPairs.heater)}
              help={pairValid(draftPairs.heater) ? null : '"On below" must be lower than "Off above" - not saved'}
              onChange={(v) => editPair('heater', { offAbove: v })}
            />
            <SwitchField label="Stop when there is no flow" checked={state.heater.stopOnNoFlow} onChange={(v) => patch('heater', { stopOnNoFlow: v })} />
            <SwitchField label="Stop on low water level" checked={state.heater.stopOnLowLevel} onChange={(v) => patch('heater', { stopOnLowLevel: v })} />
            <div className="small text-body-secondary">Always stops when the water temperature sensor fails.</div>
          </CCol>
          <CCol md={6}>
            <h6>Circulation pump</h6>
            <NumberField label="Target flow" unit="L/h" value={state.pump.targetFlowLph} onChange={(v) => patch('pump', { targetFlowLph: v })} help="The power is adjusted automatically (stepless) to hold this flow." />
            <NumberField label="Flow calibration sweep" unit="min" min={1} max={5} value={state.pump.calibrationMinutes} onChange={(v) => patch('pump', { calibrationMinutes: v })} />
          </CCol>
        </CRow>
      )}

      {tab === 'aeration & uv' && (
        <CRow className="g-3">
          <CCol md={6}>
            <h6>Aeration</h6>
            <SelectField
              label="Mode"
              value={state.aeration.mode}
              onChange={(v) => patch('aeration', { mode: v })}
              options={[
                ['schedule', 'By schedule'],
                ['oxygen', 'By dissolved oxygen (needs a Water Quality module)'],
              ]}
            />
            <NumberField label="Emergency aeration below O2 (any mode, with a Water Quality module)" unit="%" value={state.aeration.o2Emergency} onChange={(v) => patch('aeration', { o2Emergency: v })} />
            <WindowsField label="Schedule (also the fallback when the O2 sensor fails)" windows={state.aeration.windows} onChange={(v) => patch('aeration', { windows: v })} />
            {state.aeration.mode === 'oxygen' && (
              <>
                <NumberField label="On below O2" unit="%" value={draftPairs.o2.onBelow} invalid={!pairValid(draftPairs.o2)} onChange={(v) => editPair('o2', { onBelow: v })} />
                <NumberField
                  label="Off above O2"
                  unit="%"
                  value={draftPairs.o2.offAbove}
                  invalid={!pairValid(draftPairs.o2)}
                  help={pairValid(draftPairs.o2) ? null : '"On below" must be lower than "Off above" - not saved'}
                  onChange={(v) => editPair('o2', { offAbove: v })}
                />
              </>
            )}
          </CCol>
          <CCol md={6}>
            <h6>UV sterilizer</h6>
            <WindowsField label="Schedule" windows={state.uv.windows} onChange={(v) => patch('uv', { windows: v })} />
            <NumberField label="Lamp life" unit="h" value={state.uv.lampLifeHours} onChange={(v) => patch('uv', { lampLifeHours: v })} help="Replacement reminder at 5 % left." />
            <h6 className="mt-3">Treatment (biological bloom)</h6>
            <NumberField label="Duration" unit="days" min={1} value={state.treatment.days} onChange={(v) => patch('treatment', { days: v })} />
            <WindowsField label="UV schedule during a treatment" windows={state.treatment.uvWindows} onChange={(v) => patch('treatment', { uvWindows: v })} />
          </CCol>
        </CRow>
      )}

      {tab === 'water change' && (
        <CRow className="g-3">
          <CCol md={6}>
            <NumberField
              label="Daily water change"
              unit="% of volume"
              min={0}
              max={100}
              value={state.waterChange.dailyPercent}
              onChange={(v) => patch('waterChange', { dailyPercent: v })}
              help={`${((eq.volumeL * (state.waterChange.dailyPercent ?? 0)) / 100).toFixed(1)} L a day, ${dosePerSlot.toFixed(1)} L per dose`}
            />
            <TimesField
              label="Dose times (equal doses)"
              times={state.waterChange.times}
              onChange={(v) => patch('waterChange', { times: v })}
            />
          </CCol>
          <CCol md={6}>
            <NumberField label="Minimum supply pressure" unit="bar" value={state.waterChange.minSupplyBar} onChange={(v) => patch('waterChange', { minSupplyBar: v })} help="Below it a dose is skipped." />
            <NumberField label="Expected fresh-water flow" unit="L/min" value={state.waterChange.expectedLpm} onChange={(v) => patch('waterChange', { expectedLpm: v })} help="Sizes the valve's safety window (2x the expected time)." />
            <h6 className="mt-3">Fresh-water filter cartridges</h6>
            <CTable small className="align-middle mb-2">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell>Name</CTableHeaderCell>
                  <CTableHeaderCell>Capacity, L</CTableHeaderCell>
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {state.cartridge.list.map((c, i) => (
                  <CTableRow key={i}>
                    <CTableDataCell>
                      <CFormInput size="sm" value={c.name} placeholder={`Cartridge ${i + 1}`} onChange={(e) => patchCartridge(i, { name: e.target.value })} />
                    </CTableDataCell>
                    <CTableDataCell>
                      <CFormInput size="sm" type="number" min={1} step="any" style={{ width: '7rem' }} value={c.capacityL ?? ''} onChange={(e) => patchCartridge(i, { capacityL: e.target.value === '' ? 0 : Number(e.target.value) })} />
                    </CTableDataCell>
                  </CTableRow>
                ))}
              </CTableBody>
            </CTable>
            <NumberField label="Warning at" unit="% left" value={state.cartridge.warnPercent} onChange={(v) => patch('cartridge', { warnPercent: v })} />
            <NumberField label="Error at" unit="% left" value={state.cartridge.errorPercent} onChange={(v) => patch('cartridge', { errorPercent: v })} />
          </CCol>
        </CRow>
      )}

      {tab === 'level & filter' && (
        <CRow className="g-3">
          <CCol md={6}>
            <h6>On low water level, stop</h6>
            <SwitchField label="Circulation pump" checked={state.lowLevel.pump} onChange={(v) => patch('lowLevel', { pump: v })} />
            <SwitchField label="Heater" checked={state.lowLevel.heater} onChange={(v) => patch('lowLevel', { heater: v })} />
            <SwitchField label="Fertilizer dosing" checked={state.lowLevel.dosing} onChange={(v) => patch('lowLevel', { dosing: v })} />
            <SwitchField label="Water change" checked={state.lowLevel.waterChange} onChange={(v) => patch('lowLevel', { waterChange: v })} />
            <SwitchField label="UV sterilizer" checked={state.lowLevel.uv} onChange={(v) => patch('lowLevel', { uv: v })} />
            <div className="small text-body-secondary">On overflow, fresh water always stops.</div>
          </CCol>
          <CCol md={6}>
            <h6>Optional filter</h6>
            <SwitchField label="Installed (in series, with a bypass)" checked={state.optionalFilter.present} onChange={(v) => patch('optionalFilter', { present: v })} />
            <TextField label="Name" value={state.optionalFilter.name} placeholder="Optional filter" onChange={(v) => patch('optionalFilter', { name: v })} />
            <SwitchField
              label="In line now (not bypassed)"
              checked={state.optionalFilter.inLine}
              disabled={!state.optionalFilter.present}
              onChange={(v) => patch('optionalFilter', { inLine: v })}
            />
          </CCol>
        </CRow>
      )}
      {tab === 'signaling' && (
        <SignalingField groups={groups} hasLeds={false} value={state.messageGroupIds} onChange={(v) => stage({ ...state, messageGroupIds: v })} />
      )}
    </>
  )
}

AquariumControlSettingsSection.settingsTabs = TABS

export default AquariumControlSettingsSection

import React, { useState } from 'react'
import { withWqDefaults } from '../wqConfig.ts'
import { NumberField, SignalingField } from './fields'

/**
 * Settings section of "aquarium-water-quality" (AGENTS_TO_DO.md
 * 2026-10-09). The values' zone limits are the aquarium's gauge settings
 * (dashboard: a gauge's gear or the Configuration tab) - one place for a
 * value's limits; here only what is the module's own.
 */
const WaterQualitySettingsSection = ({ process, groups, extraConfigRef }) => {
  const [state, setState] = useState(() => ({ ...withWqDefaults(process.config ?? {}), messageGroupIds: process.config?.messageGroupIds ?? [] }))
  const stage = (next) => {
    setState(next)
    extraConfigRef.current = next
  }
  return (
    <>
      <NumberField label="TDS factor (TDS ppm = EC x factor)" value={state.tdsFactor} step={0.01} onChange={(v) => stage({ ...state, tdsFactor: v })} />
      <div className="small text-body-secondary">
        Zone limits of O2, EC, NO3 and NH4 are set on the aquarium dashboard (a gauge's gear or the Configuration tab).
      </div>
      <h6 className="mt-3">Signaling</h6>
      <SignalingField groups={groups} value={state.messageGroupIds} onChange={(v) => stage({ ...state, messageGroupIds: v })} />
    </>
  )
}

export default WaterQualitySettingsSection

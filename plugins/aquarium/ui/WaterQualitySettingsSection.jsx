import React, { useState } from 'react'
import { withWqDefaults } from '../wqConfig.ts'
import { NumberField } from './fields'

/**
 * Settings section of "aquarium-water-quality" (AGENTS_TO_DO.md
 * 2026-10-09). The values' zone limits are the aquarium's gauge settings
 * (dashboard: a gauge's gear or the Configuration tab) - one place for a
 * value's limits; here only what is the module's own.
 */
const WaterQualitySettingsSection = ({ process, extraConfigRef }) => {
  const [state, setState] = useState(() => withWqDefaults(process.config ?? {}))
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
    </>
  )
}

export default WaterQualitySettingsSection

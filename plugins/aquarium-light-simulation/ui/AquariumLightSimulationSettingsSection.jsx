import React, { useState } from 'react'
import NumericStepper from 'src/views/devices/NumericStepper'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-simulation')

/**
 * "Simulation Config" popup content for the "aquarium-light-simulation"
 * process kind (AGENTS_TO_DO.md, 2026-08-29) - the only thing actually
 * meant to be operator-tunable here is the ramp rate itself; the channel
 * target/actual device mappings (config.channels) are seed-migration-set
 * (which physical device pairs this process even means) and already
 * shown, with live values, in the Simulator page's own expand-row Panel
 * (AquariumLightSimulationPanel.jsx) - repeating that raw device-id list
 * here as an editable form would invite exactly the kind of
 * misconfiguration a plain form has no way to validate against real
 * hardware.
 *
 * Single-field section (registered with configField: 'rampWattsPerSecond',
 * not '*' - see AquariumLightControlSettingsSection.jsx's own comment on
 * the difference) - `extraConfigRef.current` holds the raw number itself,
 * not a wrapper object.
 */
const AquariumLightSimulationSettingsSection = ({ process, extraConfigRef }) => {
  const [rampWattsPerSecond, setRampWattsPerSecond] = useState(process.config.rampWattsPerSecond ?? 8)

  const update = (value) => {
    setRampWattsPerSecond(value)
    extraConfigRef.current = value
  }

  return (
    <div className="mb-3">
      <div className="text-body-secondary small mb-1">{t('Ramp rate (W/s)')}</div>
      <NumericStepper value={rampWattsPerSecond} step={0.5} min={0.1} editable onCommit={update} />
    </div>
  )
}

export default AquariumLightSimulationSettingsSection

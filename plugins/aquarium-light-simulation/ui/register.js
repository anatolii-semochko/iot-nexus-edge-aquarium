// Private process-kind UI registration (AGENTS.md section 31, nexus-edge
// core) - same mechanism aquarium-light-control/ui/register.js already
// uses, loaded by pluginProcessTypes.js's own
// import.meta.glob('plugins/*/ui/register.js', { eager: true }).
import React from 'react'
import { processTypeRegistry } from 'src/processTypeRegistry'
import AquariumLightSimulationSettingsSection from './AquariumLightSimulationSettingsSection'

// loaded when first shown (2026-12-02: the panels were in the main chunk - the page's start)
const AquariumLightSimulationPanel = React.lazy(() => import('./AquariumLightSimulationPanel'))

processTypeRegistry.registerPanel('aquarium-light-simulation', AquariumLightSimulationPanel)
processTypeRegistry.registerSettingsSection(
  'aquarium-light-simulation',
  AquariumLightSimulationSettingsSection,
  'rampWattsPerSecond',
)

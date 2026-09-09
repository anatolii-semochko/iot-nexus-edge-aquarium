// Private process-kind UI registration (AGENTS.md section 31, nexus-edge
// core) - same mechanism aquarium-light-control/ui/register.js already
// uses, loaded by pluginProcessTypes.js's own
// import.meta.glob('plugins/*/ui/register.js', { eager: true }).
import { processTypeRegistry } from 'src/processTypeRegistry'
import AquariumLightSimulationPanel from './AquariumLightSimulationPanel'
import AquariumLightSimulationSettingsSection from './AquariumLightSimulationSettingsSection'

processTypeRegistry.registerPanel('aquarium-light-simulation', AquariumLightSimulationPanel)
processTypeRegistry.registerSettingsSection(
  'aquarium-light-simulation',
  AquariumLightSimulationSettingsSection,
  'rampWattsPerSecond',
)

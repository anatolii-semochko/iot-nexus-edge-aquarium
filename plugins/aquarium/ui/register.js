// Private process-kind UI registration (nexus-edge AGENTS.md section 31) -
// loaded by core's import.meta.glob('plugins/*/ui/register.js').
import { processTypeRegistry } from 'src/processTypeRegistry'
import AquariumControlPanel from './AquariumControlPanel'
import AquariumControlSettingsSection from './AquariumControlSettingsSection'
import Co2ControlPanel from './Co2ControlPanel'
import Co2ControlSettingsSection from './Co2ControlSettingsSection'
import DosingPanel from './DosingPanel'
import DosingSettingsSection from './DosingSettingsSection'
import SimulationPanel from './SimulationPanel'
import WaterQualityPanel from './WaterQualityPanel'
import WaterQualitySettingsSection from './WaterQualitySettingsSection'

processTypeRegistry.registerPanel('aquarium-control', AquariumControlPanel)
// '*' - stages several top-level config sections at once (equipment,
// biology, heater, pump, ...).
processTypeRegistry.registerSettingsSection('aquarium-control', AquariumControlSettingsSection, '*')
processTypeRegistry.registerPanel('aquarium-co2-control', Co2ControlPanel)
processTypeRegistry.registerSettingsSection('aquarium-co2-control', Co2ControlSettingsSection, '*')
processTypeRegistry.registerPanel('aquarium-water-quality', WaterQualityPanel)
processTypeRegistry.registerSettingsSection('aquarium-water-quality', WaterQualitySettingsSection, '*')
processTypeRegistry.registerPanel('aquarium-nutrient-dosing', DosingPanel)
processTypeRegistry.registerSettingsSection('aquarium-nutrient-dosing', DosingSettingsSection, '*')
processTypeRegistry.registerPanel('aquarium-simulation', SimulationPanel)

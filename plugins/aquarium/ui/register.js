// Private process-kind UI registration (nexus-edge AGENTS.md section 31) -
// loaded by core's import.meta.glob('plugins/*/ui/register.js').
import { processTypeRegistry } from 'src/processTypeRegistry'
import AquariumControlPanel from './AquariumControlPanel'
import Co2ControlPanel from './Co2ControlPanel'
import DosingPanel from './DosingPanel'
import SimulationPanel from './SimulationPanel'
import WaterQualityPanel from './WaterQualityPanel'
import { makeModuleSignalingSection } from './ModuleSignalingSection'

processTypeRegistry.registerPanel('aquarium-control', AquariumControlPanel)
// The settings popups hold only the technical part - who gets the
// messages, the node's LEDs (AGENTS_TO_DO.md 2026-10-14); the aquarium's
// settings are in the dashboard's Service popup. '*' - the section stages
// its own top-level fields (`messageGroupIds`).
processTypeRegistry.registerSettingsSection('aquarium-control', makeModuleSignalingSection({ hasLeds: false }), '*')
processTypeRegistry.registerPanel('aquarium-co2-control', Co2ControlPanel)
processTypeRegistry.registerSettingsSection('aquarium-co2-control', makeModuleSignalingSection(), '*')
processTypeRegistry.registerPanel('aquarium-water-quality', WaterQualityPanel)
processTypeRegistry.registerSettingsSection('aquarium-water-quality', makeModuleSignalingSection(), '*')
processTypeRegistry.registerPanel('aquarium-nutrient-dosing', DosingPanel)
processTypeRegistry.registerSettingsSection('aquarium-nutrient-dosing', makeModuleSignalingSection(), '*')
processTypeRegistry.registerPanel('aquarium-simulation', SimulationPanel)

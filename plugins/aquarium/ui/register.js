// Private process-kind UI registration (nexus-edge AGENTS.md section 31) -
// loaded by core's import.meta.glob('plugins/*/ui/register.js').
import React from 'react'
import { processTypeRegistry } from 'src/processTypeRegistry'
import { makeModuleSignalingSection } from './ModuleSignalingSection'

// loaded when first shown (2026-12-02: the panels were in the main chunk - the page's start)
const AquariumControlPanel = React.lazy(() => import('./AquariumControlPanel'))
const Co2ControlPanel = React.lazy(() => import('./Co2ControlPanel'))
const DosingPanel = React.lazy(() => import('./DosingPanel'))
const SimulationPanel = React.lazy(() => import('./SimulationPanel'))
const WaterQualityPanel = React.lazy(() => import('./WaterQualityPanel'))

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

// The Raspberry Control Node's process UI (2026-11-28) - loaded by the core's
// pluginProcessTypes.js after builtinProcessTypes.js, so this panel replaces
// the core's simpler ControlNodePanel for this project (the runner lives here
// too: ../process.ts).
import { processTypeRegistry } from 'src/processTypeRegistry'
import { ControlNodePanel } from './ControlNodePanel'
import ControlNodeSettingsSection from './ControlNodeSettingsSection'

processTypeRegistry.registerPanel('control-node', ControlNodePanel)
// '*' - the section stages several top-level config fields at once
processTypeRegistry.registerSettingsSection('control-node', ControlNodeSettingsSection, '*')

// Private process-kind UI registration (AGENTS.md section 31,
// nexus-edge core) - loaded by pluginProcessTypes.js's own
// import.meta.glob('plugins/*/ui/register.js', { eager: true }), same
// mechanism deviceTypeRegistry's own private consumers would use. The
// `src/` alias (vite.config.mjs, nexus-edge core) resolves back into
// core's own apps/ui/src/ so this file can reach processTypeRegistry
// despite living outside that package.
import { processTypeRegistry } from 'src/processTypeRegistry'
import { AquariumLightControlProcessPanel } from './AquariumLightControlPanel'
import AquariumLightControlSettingsSection from './AquariumLightControlSettingsSection'

// Processes: the control frame and the fast test only - the rest is in
// the aquarium's Service -> Main Light (AGENTS_TO_DO.md 2026-10-15)
processTypeRegistry.registerPanel('aquarium-light-control', AquariumLightControlProcessPanel)
// '*' - this section stages an object of several top-level config fields
// at once (mainChannels, externalChannels, messageGroupIds, ...), not one
// - see processTypeRegistry.js's own doc comment on what that means to
// ProcessSettingsModal.jsx's handleSave.
processTypeRegistry.registerSettingsSection(
  'aquarium-light-control',
  AquariumLightControlSettingsSection,
  '*',
)

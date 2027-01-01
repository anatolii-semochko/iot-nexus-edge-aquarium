// Private process-kind UI registration (AGENTS.md section 31,
// Rasbora core) - loaded by pluginProcessTypes.js's own
// import.meta.glob('plugins/*/ui/register.js', { eager: true }), same
// mechanism deviceTypeRegistry's own private consumers would use. The
// `src/` alias (vite.config.mjs, Rasbora core) resolves back into
// core's own apps/ui/src/ so this file can reach processTypeRegistry
// despite living outside that package.
import React from 'react'
import { dashboardRegistry } from 'src/dashboardRegistry'
import { processTypeRegistry } from 'src/processTypeRegistry'
import AquariumLightControlSettingsSection from './AquariumLightControlSettingsSection'
import { packageT } from 'src/i18n'
// loaded when first shown (2026-12-02: the panels were in the main chunk - the page's start)
const AquariumLightControlProcessPanel = React.lazy(() =>
  import('./AquariumLightControlPanel').then((m) => ({ default: m.AquariumLightControlProcessPanel })),
)
const AquariumLightControlCard = React.lazy(() =>
  import('./AquariumLightControlPanel').then((m) => ({ default: m.AquariumLightControlCard })),
)
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-control')

// Processes: the whole panel with its tabs - a light node may run without
// an aquarium (2026-12-06); the aquarium's Service -> Main Light shows it too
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

// a Dashboard card per light (dashboardRegistry, 2026-10-16): its control
// frame and the fast test
dashboardRegistry.registerComponent({
  key: 'light.control',
  help: 'light',
  title: t('Light control'),
  description: t('The light\'s mode, power and day curves, the fast test'),
  processKind: 'aquarium-light-control',
  Component: AquariumLightControlCard,
})

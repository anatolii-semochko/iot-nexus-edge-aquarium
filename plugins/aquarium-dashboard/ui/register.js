// Aquarium Dashboard (AGENTS_TO_DO.md 2026-09-29, the card tree
// 2026-10-16) - through the core's dashboardRegistry (Rasbora AGENTS.md
// section 85, "Dashboard cards"). Loaded by the core's
// `plugins/*/ui/register.js` glob.
// - register(): the whole dashboard (the aquarium chosen on its nameplate)
//   - the Dashboard page while its card tree is empty;
// - components, one per aquarium (its Aquarium Control process): the
//   whole dashboard of that aquarium (its preview - the scene), the scene
//   alone.
import React from 'react'
import { dashboardRegistry } from 'src/dashboardRegistry'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')
// loaded when first shown (2026-12-02: the panels were in the main chunk - the page's start)
const AquariumDashboard = React.lazy(() => import('./AquariumDashboard'))
const AquariumFleet = React.lazy(() => import('./AquariumFleet'))
const AquariumFleetSettings = React.lazy(() => import('./AquariumFleetSettings'))
const PhotoAvatar = React.lazy(() => import('./PhotoAvatar'))

// (a .js file - no JSX)
const h = React.createElement
const Scene = ({ process }) => h(AquariumDashboard, { aquariumId: process.node_id, part: 'scene' })
// the cards' pictures (avatars): the scene scaled into the block (the first - "auto"), the newest photo
const AVATARS = [
  { key: 'scene', title: t('The scene'), Component: Scene, fit: true },
  { key: 'photo', title: t('The newest photo'), Component: PhotoAvatar },
]

// the park's control: the chosen aquariums, this system's and the remote ones', under a level's cards (AGENTS_TO_DO.md 2026-12-31)
dashboardRegistry.registerComponent({
  key: 'aquarium.fleet',
  help: 'park',
  title: t('Aquarium park'),
  description: t('Control of the aquariums you connect to it, the remote ones too: their state, control and settings, the works in order, what is going to be a problem. For the place under the cards.'),
  Component: AquariumFleet,
  ParamsEditor: AquariumFleetSettings,
  ownTitle: true,
})
dashboardRegistry.register(AquariumDashboard)
dashboardRegistry.registerComponent({
  key: 'aquarium.dashboard',
  help: 'aquarium',
  title: t('Aquarium dashboard'),
  description: t('The aquarium whole: the light, the scene, the cabinet with its photo and maintenance'),
  processKind: 'aquarium-control',
  Component: ({ process }) => h(AquariumDashboard, { aquariumId: process.node_id }),
  avatars: AVATARS,
})
dashboardRegistry.registerComponent({
  key: 'aquarium.scene',
  title: t('Aquarium scene'),
  description: t('The tank with its live gauges and equipment'),
  processKind: 'aquarium-control',
  Component: Scene,
  avatars: AVATARS,
})

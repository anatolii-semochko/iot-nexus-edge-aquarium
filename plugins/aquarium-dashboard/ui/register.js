// Aquarium Dashboard (AGENTS_TO_DO.md 2026-09-29, the card tree
// 2026-10-16) - through the core's dashboardRegistry (nexus-edge AGENTS.md
// section 85, "Dashboard cards"). Loaded by the core's
// `plugins/*/ui/register.js` glob.
// - register(): the whole dashboard (the aquarium chosen on its nameplate)
//   - the Dashboard page while its card tree is empty;
// - components, one per aquarium (its Aquarium Control process): the
//   whole dashboard of that aquarium (its preview - the scene), the scene
//   alone.
import React from 'react'
import { dashboardRegistry } from 'src/dashboardRegistry'
import AquariumDashboard from './AquariumDashboard'
import PhotoAvatar from './PhotoAvatar'

// (a .js file - no JSX)
const h = React.createElement
const Scene = ({ process }) => h(AquariumDashboard, { aquariumId: process.node_id, part: 'scene' })
// the cards' pictures (avatars): the scene scaled into the block (the first - "auto"), the newest photo
const AVATARS = [
  { key: 'scene', title: 'The scene', Component: Scene, fit: true },
  { key: 'photo', title: 'The newest photo', Component: PhotoAvatar },
]

dashboardRegistry.register(AquariumDashboard)
dashboardRegistry.registerComponent({
  key: 'aquarium.dashboard',
  title: 'Aquarium dashboard',
  description: 'The aquarium whole: the light, the scene, the cabinet with its photo and maintenance',
  processKind: 'aquarium-control',
  Component: ({ process }) => h(AquariumDashboard, { aquariumId: process.node_id }),
  avatars: AVATARS,
})
dashboardRegistry.registerComponent({
  key: 'aquarium.scene',
  title: 'Aquarium scene',
  description: 'The tank with its live gauges and equipment',
  processKind: 'aquarium-control',
  Component: Scene,
  avatars: AVATARS,
})

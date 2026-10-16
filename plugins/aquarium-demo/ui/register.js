import React from 'react'
import { dashboardRegistry } from 'src/dashboardRegistry'
import AquariumDemo from './AquariumDemo'

// The aquarium demo (AGENTS_TO_DO.md 2026-10-16, tech debt 16) - a system
// Dashboard component (no process): the demo aquarium with its element
// states table and the scenario player; its avatar - the demo scene.
const h = React.createElement

dashboardRegistry.registerComponent({
  key: 'aquarium.demo',
  title: 'Aquarium demo',
  description: 'The demo aquarium - its elements edited by hand, a 60-second scenario (videos, the site)',
  Component: () => h(AquariumDemo),
  avatars: [{ key: 'scene', title: 'The demo scene', Component: () => h(AquariumDemo, { part: 'scene' }), fit: true }],
})

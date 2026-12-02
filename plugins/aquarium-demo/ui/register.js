import React from 'react'
import { dashboardRegistry } from 'src/dashboardRegistry'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-demo')
// loaded when first shown (2026-12-02: it was in the main chunk - the page's start)
const AquariumDemo = React.lazy(() => import('./AquariumDemo'))

// The aquarium demo (AGENTS_TO_DO.md 2026-10-16, tech debt 16) - a system
// Dashboard component (no process): the demo aquarium with its element
// states table and the scenario player; its avatar - the demo scene.
const h = React.createElement

dashboardRegistry.registerComponent({
  key: 'aquarium.demo',
  title: t('Aquarium demo'),
  description: t('The demo aquarium - its elements edited by hand, a 60-second scenario (videos, the site)'),
  Component: () => h(AquariumDemo),
  avatars: [{ key: 'scene', title: t('The demo scene'), Component: () => h(AquariumDemo, { part: 'scene' }), fit: true }],
})

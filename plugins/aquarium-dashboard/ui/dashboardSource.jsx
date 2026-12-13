import React, { createContext, useContext } from 'react'

// What the dashboard shows that doesn't come from a live aquarium
// (AGENTS_TO_DO.md 2026-10-16, tech debt 16 - the demo moved out into its
// own package, plugins/aquarium-demo): the shared views (the cabinet's
// maintenance list, the Statistic tab, the photo block) take it from here
// when there is no live aquarium (`live` null), and know nothing of where
// it comes from. Each optional:
// - `maintenanceItems(elements, seriesSource)` - the MAINTENANCE list (a
//   live aquarium - its base process's metrics.maintenance);
// - `statistics()` - {periods: [label], rows: [[group, name, unit, values[], decimals]]};
// - `samplePhoto` - an image URL for the photo block.
const DashboardSourceContext = createContext({})

export const DashboardSourceProvider = ({ value, children }) => (
  <DashboardSourceContext.Provider value={value}>{children}</DashboardSourceContext.Provider>
)

export const useDashboardSource = () => useContext(DashboardSourceContext)

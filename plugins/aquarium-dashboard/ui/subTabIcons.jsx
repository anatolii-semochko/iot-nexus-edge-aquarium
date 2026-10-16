import React from 'react'
import { SubTabIcon } from 'src/components/SubTabs'

// The Service popup's sub-tab icons (AGENTS_TO_DO.md 2026-10-15, AQUARIUM
// V13.png) - one set with the light's (aquarium-light-control/ui/
// tabIcons.jsx): thin line drawings on SubTabIcon's 24 x 24 box.

// Parameters: three sliders.
export const ParametersTabIcon = () => (
  <SubTabIcon>
    <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
    <circle cx="15" cy="6" r="2" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="17" cy="18" r="2" />
  </SubTabIcon>
)

// Schedules: a calendar sheet with a clock hand.
export const SchedulesTabIcon = () => (
  <SubTabIcon>
    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    <path d="M12 12.5v3h2.5" />
  </SubTabIcon>
)

// Messages: a bell.
export const MessagesTabIcon = () => (
  <SubTabIcon>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </SubTabIcon>
)

// Logs: a recorded line over its axes.
export const LogsTabIcon = () => (
  <SubTabIcon>
    <path d="M4 3.5v16.5h16.5" />
    <path d="M7 15.5l3.5-4.5 3 2.5 5-6.5" />
    <circle cx="18.5" cy="7" r="1.3" />
  </SubTabIcon>
)

// Safety: a shield with a tick.
export const SafetyTabIcon = () => (
  <SubTabIcon>
    <path d="M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z" />
    <path d="M8.8 12.2l2.2 2.2 4.2-4.4" />
  </SubTabIcon>
)

// Parents: one service over two - the dependency tree.
export const ParentsTabIcon = () => (
  <SubTabIcon>
    <rect x="9" y="3" width="6" height="5" rx="1.2" />
    <rect x="3.5" y="16" width="6" height="5" rx="1.2" />
    <rect x="14.5" y="16" width="6" height="5" rx="1.2" />
    <path d="M12 8v4M6.5 16v-2a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v2" />
  </SubTabIcon>
)

// Advanced: a gear.
export const AdvancedTabIcon = () => (
  <SubTabIcon>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
    <circle cx="12" cy="12" r="6.3" />
  </SubTabIcon>
)

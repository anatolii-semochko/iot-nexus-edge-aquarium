import React from 'react'
import { SubTabIcon } from 'src/components/SubTabs'

// The light panel's tab icons (AGENTS_TO_DO.md 2026-10-15, AQUARIUM
// V13.png) - one set with the aquarium Service popup's sub-tabs
// (aquarium-dashboard/ui/subTabIcons.jsx): thin line drawings on
// SubTabIcon's 24 x 24 box.

// Control: a dial with its needle.
export const ControlTabIcon = () => (
  <SubTabIcon>
    <path d="M4.5 17a8 8 0 1 1 15 0" />
    <path d="M12 14.5l3.5-4" />
    <circle cx="12" cy="15" r="1.4" />
    <path d="M4.5 20h15" />
  </SubTabIcon>
)

// Year: the year's cycle - a circle of arrows.
export const YearTabIcon = () => (
  <SubTabIcon>
    <path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12a7.5 7.5 0 0 1 13.2-4.9" />
    <path d="M17.7 3.5v3.6h-3.6M6.3 20.5v-3.6h3.6" />
  </SubTabIcon>
)

// Month: a calendar sheet with its days.
export const MonthTabIcon = () => (
  <SubTabIcon>
    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    <path d="M7.5 13h.01M12 13h.01M16.5 13h.01M7.5 16.5h.01M12 16.5h.01" strokeWidth={2.4} />
  </SubTabIcon>
)

// Week: seven days in a row.
export const WeekTabIcon = () => (
  <SubTabIcon>
    <rect x="3" y="7" width="18" height="10" rx="2" />
    <path d="M5.6 7v10M8.1 7v10M10.7 7v10M13.3 7v10M15.9 7v10M18.4 7v10" strokeWidth={1.1} />
  </SubTabIcon>
)

// Day: the sun.
export const DayTabIcon = () => (
  <SubTabIcon>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </SubTabIcon>
)

// Day curves: a day's power curve over its axis.
export const CurvesTabIcon = () => (
  <SubTabIcon>
    <path d="M3.5 20h17M3.5 20V4" />
    <path d="M5.5 18c3 0 3.5-10 6.5-10s3.5 10 6.5 10" />
  </SubTabIcon>
)

// Spectrum profiles: a prism splitting a ray.
export const SpectrumTabIcon = () => (
  <SubTabIcon>
    <path d="M10 4.5l6 11H4z" />
    <path d="M2 12.5l5.5-1.8" />
    <path d="M13.4 10.8l7.6-3M14.4 12.6l7 0M15.4 14.4l6 3" />
  </SubTabIcon>
)

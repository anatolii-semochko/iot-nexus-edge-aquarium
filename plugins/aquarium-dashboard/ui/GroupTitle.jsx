import React from 'react'

// The one heading style of a group inside the dashboard's popups
// (AGENTS_TO_DO.md 2026-10-11 - Service -> Profile's form cards, Service
// -> Devices' modules; use it for any new group there). An <h3>, semibold,
// its color halfway between the body text and the secondary grey - mixed
// from the theme's own colors, so it holds in the dark theme too.
const STYLE = {
  fontWeight: 600,
  color: 'color-mix(in srgb, var(--cui-body-color) 50%, var(--cui-secondary-color))',
}

const GroupTitle = ({ children, className = 'mb-0' }) => (
  <h3 className={className} style={STYLE}>
    {children}
  </h3>
)

export default GroupTitle

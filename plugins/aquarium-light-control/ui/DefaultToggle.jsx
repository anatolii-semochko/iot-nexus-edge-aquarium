import React from 'react'
import { cilStar } from '@coreui/icons'
import IconButton from 'src/components/IconButton'

// "Is this the default" action-bar toggle (Light Profiles / Power
// Curves Actions column, AGENTS_TO_DO.md 2026-09-06) - lives in the
// Actions button group now (first, before Delete), not its own table
// column - a star, filled `warning` when this row IS the default,
// plain outline otherwise, same active/inactive coloring convention as
// the "Plant" toggle in AquariumLightControlSettingsSection.jsx.
// Clicking a non-default row calls the same `/set-default` route the
// old dedicated column (and, before that, the editor's own "Set
// default" button) used. Clicking the already-default row is a no-op
// (`disabled` when `active`) - there is no "unset", same rule the
// delete-protection tooltip already states ("set a different default
// first").
const DefaultToggle = ({ active, onClick, disabled }) => (
  <IconButton
    icon={cilStar}
    size="sm"
    center
    color={active ? 'warning' : 'secondary'}
    // `null`, not `undefined` - IconButton's own `variant = 'outline'`
    // default parameter only backfills on `undefined`, so passing
    // `undefined` here for the active/solid case would silently fall
    // through to 'outline' instead (found live - the "default" star
    // rendered outlined instead of filled).
    variant={active ? null : 'outline'}
    disabled={disabled || active}
    title="Default"
    ariaLabel={active ? 'Default' : 'Set as default'}
    onClick={onClick}
  />
)

export default DefaultToggle

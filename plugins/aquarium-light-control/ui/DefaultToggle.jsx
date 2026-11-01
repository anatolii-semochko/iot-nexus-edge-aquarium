import React from 'react'
import { cilStar } from '@coreui/icons'
import IconButton from 'src/components/IconButton'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-control')

// "Is this the one" action-bar toggle (Light Profiles / Power Curves
// Actions column, AGENTS_TO_DO.md 2026-09-06; reused by Programs'
// "active" concept 2026-09-07 via the `label` prop, since the
// underlying star-toggle behavior is identical even though the field
// is called `is_active` there, not `is_default`) - lives in the
// Actions button group now (first, before Delete), not its own table
// column - a star, filled `warning` when this row IS the one, plain
// outline otherwise, same active/inactive coloring convention as the
// "Plant" toggle in AquariumLightControlSettingsSection.jsx. Clicking a
// non-active row calls whichever "make this the one" route/handler the
// caller wired up (`/set-default` for Light Profiles/Power Curves,
// `/set-active` for Programs). Clicking the already-active row is a
// no-op (`disabled` when `active`) - there is no "unset", same rule the
// delete-protection tooltip already states ("set a different default/
// active one first").
const DefaultToggle = ({ active, onClick, disabled, label = t('Default') }) => (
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
    title={label}
    ariaLabel={active ? label : t('Set as {{toLowerCase}}', { toLowerCase: label.toLowerCase() })}
    onClick={onClick}
  />
)

export default DefaultToggle

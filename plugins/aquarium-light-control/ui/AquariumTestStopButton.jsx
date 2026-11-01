import React from 'react'
import { CButton } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilMediaPlay, cilMediaStop } from '@coreui/icons'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-control')

// Shared Test/Stop playback control (AGENTS_TO_DO.md 2026-09-21,
// Test/Stop epic) - same "wrap a plain button, own domain logic" shape
// ConfirmDeleteButton.jsx already established for this plugin's own
// action buttons, but this one needs a TEXT option core's own
// IconButton doesn't support (`showLabel` - Day Curves/Day Profiles/
// Spectrum Profiles' own Actions columns want icon-only, the Control
// tab's own prominent Test button wants "Test"/"Stop" text), so it
// wraps CButton/CIcon directly instead of IconButton.
//
// `active` - is THIS specific button's own target (a row's template/
// curve/profile, or the Control tab's own currently-active one) the
// one a Test is CURRENTLY running for - the caller derives this by
// comparing its own identity against the live-metrics `test` field
// (process.ts's own broadcast, AGENTS_TO_DO.md 2026-09-21 - "будь-яка
// відкрита вкладка визначає... порівнюючи kind+id, безплатно"), not
// something this component tracks itself. `onStart`/`onStop` are the
// caller's own handlers (hit POST .../test/start or .../test/stop) -
// same "dumb component, smart caller" split ConfirmDeleteButton's own
// `onConfirm` already uses.
//
// Fixed width in EITHER mode (icon-only matches IconButton's own
// 2.25rem convention; label mode gets its own wider fixed width) so
// toggling between Test/Stop never visibly reflows whatever row/form
// it sits in - "Test"/"Stop" happen to already be the same length, but
// the fixed width is explicit, not just incidental on that.
const ICON_WIDTH = '2.25rem'
const LABEL_WIDTH = '4.5rem'

const AquariumTestStopButton = ({ active, onStart, onStop, disabled, showLabel = false, label }) => {
  const isRunning = Boolean(active)
  const icon = isRunning ? cilMediaStop : cilMediaPlay
  const color = isRunning ? 'danger' : 'success'
  const text = isRunning ? t('Stop') : t('Test')
  const ariaLabel = isRunning ? t('Stop {{v0}}', { v0: label ?? 'test' }) : t('Test {{v0}}', { v0: label ?? '' }).trim()

  return (
    <CButton
      size="sm"
      color={color}
      disabled={disabled}
      style={{ width: showLabel ? LABEL_WIDTH : ICON_WIDTH }}
      onClick={isRunning ? onStop : onStart}
      aria-label={ariaLabel}
      title={ariaLabel}
    >
      <CIcon icon={icon} className={showLabel ? 'me-1' : 'align-middle'} />
      {showLabel && text}
    </CButton>
  )
}

export default AquariumTestStopButton

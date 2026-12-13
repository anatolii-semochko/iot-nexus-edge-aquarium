import React from 'react'
import { CAlert } from '@coreui/react'
import AquariumLightControlPanel from '../../../aquarium-light-control/ui/AquariumLightControlPanel'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Service -> Main Light (AGENTS_TO_DO.md 2026-10-13): the aquarium's own
// light process's panel - the same one Processes shows (its Control, the
// year / month / week / day profiles, the day curves, the spectrum
// profiles; plugins/aquarium-light-control), imported, not copied. Its
// own tab strip sits inside the tab; the Service popup scrolls it.
export const MainLightTab = ({ live }) =>
  live.light ? <AquariumLightControlPanel process={live.light} /> : <CAlert color="info">{t('No light is attached to this aquarium.')}</CAlert>

// Service -> External Light: a light outside the aquarium (the room) -
// not built yet.
export const ExternalLightTab = () => <CAlert color="info">{t('The external light is not implemented yet.')}</CAlert>

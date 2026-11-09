import React, { useEffect, useState } from 'react'
import { CAlert, CSpinner } from '@coreui/react'
import { api } from 'src/api/client'
import { AquariumLightStrip } from '../../aquarium-light-control/ui/AquariumLightControlPanel'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The main light's panel above the aquarium (AQUARIUM V5, 2026-10-11;
// the Main Light tab before): the Aquarium Light Control process's own
// control frame in its compact form (2026-11-09, the user: the full frame
// was as tall as the aquarium on a phone) - `AquariumLightStrip`: the mode,
// the clock and the live power in one row, the light band and the day
// curve, `height` px (a third of the aquarium panel's, AquariumView.jsx).
// The same data as the process's Control tab, which keeps the whole frame.
// Shown / hidden by the Light icon of the control panel.

const LIGHT_KIND = 'aquarium-light-control'

// `live` - useAquariumLive's result: the light attached to this aquarium
// (by parent_id/node_id). The demo takes the first light process.
const LightPanel = ({ live, height }) => {
  const [process, setProcess] = useState(undefined)
  const [error, setError] = useState(null)
  const liveLight = live?.aquarium ? (live.light ?? null) : undefined
  useEffect(() => {
    if (liveLight !== undefined) return
    api
      .listProcesses()
      .then((list) => setProcess(list.find((p) => p.kind === LIGHT_KIND) ?? null))
      .catch((err) => setError(err.message))
  }, [liveLight])
  const shown = liveLight ?? process
  if (error) return <CAlert color="danger">{error}</CAlert>
  if (shown === undefined) return <CSpinner size="sm" />
  if (!shown) return <CAlert color="info">{t('No light is attached to this aquarium (Nodes - the light node\'s settings - Attached to).')}</CAlert>
  return <AquariumLightStrip process={shown} height={height} />
}

export default LightPanel

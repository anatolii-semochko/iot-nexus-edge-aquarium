import React, { useEffect, useState } from 'react'
import { CAlert, CSpinner } from '@coreui/react'
import { api } from 'src/api/client'
import { AquariumLightControlTab } from '../../../aquarium-light-control/ui/AquariumLightControlPanel'

// Main Light tab (AGENTS_TO_DO.md 2026-10-06): the Aquarium Light Control
// process's own Control tab - template selection, quick Test, the day
// chart - the very same component, not a copy, so both places always
// agree.

const LIGHT_KIND = 'aquarium-light-control'

// `live` - useAquariumLive's result: the light attached to this aquarium
// (by parent_id/node_id). The demo takes the first light process.
const MainLightTab = ({ live }) => {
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
  if (liveLight === null) return <CAlert color="info">No light is attached to this aquarium (Nodes - the light node's settings - Attached to).</CAlert>
  if (liveLight) return <AquariumLightControlTab process={liveLight} />
  if (error) return <CAlert color="danger">{error}</CAlert>
  if (process === undefined) return <CSpinner size="sm" />
  if (!process) return <CAlert color="info">No Aquarium Light Control process is configured.</CAlert>
  return <AquariumLightControlTab process={process} />
}

export default MainLightTab

import React, { useEffect, useState } from 'react'
import { CAlert, CSpinner } from '@coreui/react'
import { api } from 'src/api/client'
import { AquariumLightControlTab } from '../../../aquarium-light-control/ui/AquariumLightControlPanel'

// Main Light tab (AGENTS_TO_DO.md 2026-10-06): the Aquarium Light Control
// process's own Control tab - template selection, quick Test, the day
// chart - the very same component, not a copy, so both places always
// agree. Real data: the first process of kind `aquarium-light-control`.

const LIGHT_KIND = 'aquarium-light-control'

const MainLightTab = () => {
  const [process, setProcess] = useState(undefined)
  const [error, setError] = useState(null)
  useEffect(() => {
    api
      .listProcesses()
      .then((list) => setProcess(list.find((p) => p.kind === LIGHT_KIND) ?? null))
      .catch((err) => setError(err.message))
  }, [])
  if (error) return <CAlert color="danger">{error}</CAlert>
  if (process === undefined) return <CSpinner size="sm" />
  if (!process) return <CAlert color="info">No Aquarium Light Control process is configured.</CAlert>
  return <AquariumLightControlTab process={process} />
}

export default MainLightTab

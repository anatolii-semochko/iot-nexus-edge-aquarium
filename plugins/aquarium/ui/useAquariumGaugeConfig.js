import { useEffect, useState } from 'react'
import { api, request } from 'src/api/client'

// The aquarium's gauge settings (base process config `gauges`, see
// ../gauges.ts) for a module node: node -> its aquarium (parent_id) -> the
// aquarium-control process of that node.
export const useAquariumGaugeConfig = (moduleNodeId) => {
  const [config, setConfig] = useState({})
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const node = await request(`/nodes/${moduleNodeId}`)
      const aquariumId = node?.parent_id ?? null
      if (aquariumId === null) return
      const procs = await api.listProcesses()
      const control = procs.find((p) => p.kind === 'aquarium-control' && p.node_id === aquariumId)
      if (!cancelled) setConfig(control?.config?.gauges ?? {})
    })().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [moduleNodeId])
  return config
}

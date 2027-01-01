import { useEffect, useMemo, useState } from 'react'
import { api } from 'src/api/client'
import { useProcessesLiveState } from 'src/api/useLiveProcess'
import { snapshotFrom } from '../../aquarium/gauges.ts'
import { liveElements } from '../../aquarium/liveModel.ts'

// The dashboard's live data for one aquarium (AGENTS_TO_DO.md
// 2026-10-09). Aquariums = Aquarium Control nodes; everything else is
// found from the chosen one by id (`parent_id`, `node_id`) - never by
// name. Nodes/processes are listed every RELOAD_MS (new modules, changed
// configs); the processes' metrics are overlaid live (the fleet snapshot
// push the Processes page uses).

const RELOAD_MS = 30_000

/**
 * One aquarium's data for the dashboard's views - from this system's nodes and processes, or from a remote system's
 * report (AquariumFleet.jsx): found by `parent_id` / `node_id`, the same either way.
 */
export const aquariumLive = (aquarium, nodes, processes) => {
  const members = nodes.filter((n) => n.id === aquarium.id || n.parent_id === aquarium.id)
  const memberIds = new Set(members.map((n) => n.id))
  const byKind = (kind) => processes.find((p) => p.kind === kind && memberIds.has(p.node_id)) ?? null
  const control = processes.find((p) => p.kind === 'aquarium-control' && p.node_id === aquarium.id) ?? null
  const snap = snapshotFrom(aquarium.id, nodes, processes)
  const light = byKind('aquarium-light-control')
  const dosing = byKind('aquarium-nutrient-dosing')
  const weather = processes.find((p) => p.kind === 'weather-control') ?? null
  return {
    loading: false,
    aquarium,
    members,
    processes: processes.filter((p) => memberIds.has(p.node_id)),
    control,
    light,
    dosing,
    co2: byKind('aquarium-co2-control'),
    waterQuality: byKind('aquarium-water-quality'),
    snap,
    elements: liveElements(snap, control?.config?.gauges ?? {}, { light, dosing, weather }),
  }
}

export const useAquariumLive = (selectedId) => {
  const [nodes, setNodes] = useState(null)
  const [processes, setProcesses] = useState([])
  const [error, setError] = useState(null)
  const [reload, setReload] = useState(0)
  const live = useProcessesLiveState()

  useEffect(() => {
    let cancelled = false
    Promise.all([api.listNodes(), api.listProcesses()])
      .then(([n, p]) => {
        if (cancelled) return
        setNodes(n)
        setProcesses(p)
        setError(null)
      })
      .catch((err) => !cancelled && setError(err.message))
    const timer = setTimeout(() => setReload((r) => r + 1), RELOAD_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [reload])

  return useMemo(() => {
    const aquariums = (nodes ?? []).filter((n) => n.type === 'aquarium-control').sort((a, b) => a.id - b.id)
    const aquarium = aquariums.find((a) => a.id === selectedId) ?? aquariums[0] ?? null
    if (!aquarium) return { loading: nodes === null, error, aquariums, aquarium: null, refresh: () => setReload((r) => r + 1) }
    // active warnings / errors ({type, code, text}) - from the live push only
    const withLive = processes.map((p) => ({ ...p, metrics: live[p.id]?.metrics ?? p.metrics, messages: live[p.id]?.messages ?? [] }))
    return { ...aquariumLive(aquarium, nodes, withLive), error, aquariums, refresh: () => setReload((r) => r + 1) }
  }, [nodes, processes, live, selectedId, error])
}

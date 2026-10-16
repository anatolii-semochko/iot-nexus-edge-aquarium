import { useEffect, useRef, useState } from 'react'
import { api } from 'src/api/client'
import { withCo2Defaults } from '../../../aquarium/co2Config.ts'
import { withControlDefaults } from '../../../aquarium/controlConfig.ts'
import { withDosingDefaults } from '../../../aquarium/dosingConfig.ts'
import { patchFor, readPath } from '../../../aquarium/safety.ts'
import { withServiceDefaults } from '../../../aquarium/services.ts'
import { withWqDefaults } from '../../../aquarium/wqConfig.ts'
import { sameValue } from '../sameValue'

// Process settings edited field by field (Service -> Settings, like its
// gauge fields): a field is saved when it is committed - its top-level
// section, merged over the live config. An edit shows at once and stays
// over the live config until the reload brings it back (or the save
// fails). Writes of one process go one after another, each built on the
// edits before it - quick edits never overwrite each other (Service ->
// Control uses it too). `bind` - safety.ts Binding {owner, path}.
// Each write names the stamps of its sections it saw (`$seen`, the
// process's config_stamps - AGENTS_TO_DO.md 2026-10-16, tech debt 6): a
// section someone else changed since is refused (409) - the error says
// who, the reload shows their values. Its own writes' stamps (the PATCH
// answers) count as seen, so quick edits of one section don't refuse
// each other.

// the control config with its services merged service by service (services.ts)
const controlMerged = (c) => ({ ...withControlDefaults(c), services: withServiceDefaults(c.services) })
// the light process's config as it is (its own defaults live in the light plugin)
const MERGE = { control: controlMerged, co2: withCo2Defaults, dosing: withDosingDefaults, waterQuality: withWqDefaults, light: (c) => c }

// `live` - useAquariumLive's result, or null in the demo (nothing to edit)
export const useConfigEdits = (live) => {
  // owner -> section -> {value, savedFrom}: an edit shown over the live
  // config; `savedFrom` - the live config object when its save finished
  const [pending, setPending] = useState({})
  // the same, current at once (several commits before a re-render build on each other)
  const latest = useRef({})
  // one write at a time per process, in the order of the commits
  const queues = useRef({})
  // owner -> the stamps this editor's own writes got back
  const ownStamps = useRef({})
  const [error, setError] = useState(null)
  const processOf = { control: live?.control, co2: live?.co2, dosing: live?.dosing, waterQuality: live?.waterQuality, light: live?.light }
  // the processes as of the latest render (a write finishing later reads them)
  const current = useRef(processOf)
  current.current = processOf
  const base = (owner) => (processOf[owner] ? MERGE[owner](processOf[owner].config ?? {}) : null)
  const configFrom = (owner, edits) => {
    const b = base(owner)
    return b && { ...b, ...Object.fromEntries(Object.entries(edits[owner] ?? {}).map(([k, e]) => [k, e.value])) }
  }
  const config = (owner) => configFrom(owner, pending)
  const update = (fn) => {
    latest.current = fn(latest.current)
    setPending(latest.current)
  }

  // an edit is dropped once the live config shows it, or once a reload
  // came after its save (the live config is newer than the edit then)
  const done = Object.entries(pending).flatMap(([owner, sections]) =>
    Object.entries(sections)
      .filter(([section, e]) => sameValue(base(owner)?.[section], e.value) || (e.savedFrom && e.savedFrom !== processOf[owner]?.config))
      .map(([section]) => `${owner}.${section}`),
  )
  useEffect(() => {
    if (done.length === 0) return
    update((p) => {
      const next = { ...p }
      done.forEach((key) => {
        const [owner, section] = key.split('.')
        next[owner] = { ...next[owner] }
        delete next[owner][section]
      })
      return next
    })
  }, [done.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const value = (bind) => readPath(config(bind.owner), bind.path)
  // several fields of one owner at once (e.g. a band's two points)
  const commitMany = (owner, changes) => {
    let next = configFrom(owner, latest.current)
    changes.forEach(([path, v]) => {
      next = { ...next, ...patchFor(next, path, v) }
    })
    const sections = [...new Set(changes.map(([path]) => path[0]))]
    const patch = Object.fromEntries(sections.map((s) => [s, next[s]]))
    const entries = Object.fromEntries(sections.map((s) => [s, { value: next[s], savedFrom: null }]))
    update((p) => ({ ...p, [owner]: { ...(p[owner] ?? {}), ...entries } }))
    setError(null)
    const id = processOf[owner].id
    const write = (queues.current[owner] ?? Promise.resolve()).then(async () => {
      try {
        // the newest stamp known of each section: the live row's or an own write's
        const liveStamps = current.current[owner]?.config_stamps ?? {}
        const newest = (s) => [liveStamps[s]?.at, ownStamps.current[owner]?.[s]?.at].filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null
        const result = await api.setProcessConfig(id, { ...patch, $seen: Object.fromEntries(sections.map((s) => [s, newest(s)])) })
        if (result?.stamps) ownStamps.current[owner] = result.stamps
        const from = current.current[owner]?.config
        // still this edit (not a later one of the same section)
        update((p) => ({
          ...p,
          [owner]: Object.fromEntries(
            Object.entries(p[owner] ?? {}).map(([k, e]) => [k, entries[k] && e.value === entries[k].value ? { ...e, savedFrom: from } : e]),
          ),
        }))
        live.refresh()
      } catch (err) {
        setError(err.message)
        // changed by someone else (409): show their values
        if (err.status === 409) live.refresh()
        update((p) => {
          const mine = { ...(p[owner] ?? {}) }
          sections.forEach((s) => mine[s]?.value === entries[s].value && delete mine[s])
          return { ...p, [owner]: mine }
        })
      }
    })
    queues.current[owner] = write
    return write
  }
  const commit = (bind, v) => commitMany(bind.owner, [[bind.path, v]])
  return { has: (owner) => Boolean(processOf[owner]), config, value, commit, commitMany, error }
}

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { request } from 'src/api/client'
import { periodDomain } from './gaugeModel'

// Where the gauges' graphs and the History tab get their curves
// (AGENTS_TO_DO.md 2026-10-09). One function, `(seriesKey, value,
// period | {start, end}, now) => points[] | null`, from the context:
// - live (`LiveSeriesProvider`): the aquarium's own history
//   (GET /aquarium-history), keyed "<gauge>.<value>" as the base process
//   writes it, cached per key and range and refetched when the range moves
//   (the panel's clock ticks once a minute). null while loading;
// - any other source (`SeriesProvider` - e.g. the demo package,
//   plugins/aquarium-demo, 2026-10-16); none - no curves.

const noSource = () => null
const SeriesContext = createContext(noSource)

/** A series source of its own (the demo's shapes). */
export const SeriesProvider = ({ source, children }) => <SeriesContext.Provider value={source}>{children}</SeriesContext.Provider>

export const useSeriesSource = () => useContext(SeriesContext)

const POINTS = 240

export const LiveSeriesProvider = ({ aquariumNodeId, children }) => {
  const cache = useRef(new Map()) // "<key>|<start>|<end>" -> points
  const pending = useRef(new Set())
  const [version, setVersion] = useState(0)

  useEffect(() => {
    cache.current.clear()
  }, [aquariumNodeId])

  const source = useCallback(
    (seriesKey, value, period, now) => {
      const [start, end] = typeof period === 'object' ? [period.start, period.end] : periodDomain(period, now)
      const id = `${seriesKey}|${Math.round(start / 60000)}|${Math.round(end / 60000)}`
      if (cache.current.has(id)) return cache.current.get(id)
      if (!pending.current.has(id)) {
        pending.current.add(id)
        request(`/aquarium-history?aquariumNodeId=${aquariumNodeId}&from=${Math.round(start)}&to=${Math.round(end)}&keys=${encodeURIComponent(seriesKey)}&points=${POINTS}`)
          .then((res) => {
            const points = res.series?.[seriesKey] ?? []
            // the curve ends at the current reading, like the demo ones
            if (value?.value != null && points.length > 0) points.push({ t: end, v: value.value })
            cache.current.set(id, points)
          })
          .catch(() => cache.current.set(id, []))
          .finally(() => {
            pending.current.delete(id)
            setVersion((n) => n + 1)
          })
      }
      return null
    },
    [aquariumNodeId],
  )
  // a new function per loaded batch, so the consumers re-render with it
  const value = useMemo(() => (...args) => source(...args), [source, version])
  return <SeriesContext.Provider value={value}>{children}</SeriesContext.Provider>
}

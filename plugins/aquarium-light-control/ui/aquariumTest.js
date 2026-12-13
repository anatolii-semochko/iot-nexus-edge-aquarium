import { request } from 'src/api/client'
import { useNow } from 'src/hooks/useNow'

// Test/Stop playback - shared helpers (AGENTS_TO_DO.md 2026-09-21,
// Test/Stop epic) - every consumer (Day Curves/Day Profiles/Spectrum
// Profiles/Control tab) hits the SAME two private routes and needs the
// SAME duration options, so this lives in one place rather than four
// copies.

// Durations come from the plugin's shared testPlayback.ts (also read by
// process.ts on the server) - re-exported so UI callers keep importing
// them from here. Change the values there, not here.
export { TEST_DURATION_OPTIONS_SEC, DEFAULT_TEST_DURATION_SEC } from '../testPlayback.ts'

// `kind: "template"` - a saved Spectrum Profile row, played statically.
// `kind: "liveSpectrum"` - the Spectrum Profiles editor's own live
// unsaved draft (channelSpectrum/basePowerWatts values straight from
// the form, not a DB id) - also static.
// `kind: "profile"` - a Day Curve/Day Profile/Week/Month/Year row (or
// the Control tab's own currently-active selection), played back over
// its own accelerated virtual clock (process.ts's own fast timer).
//
// Both address one light process by id - a fleet has one per light node.
export const startAquariumTest = (processId, payload) =>
  request('/aquarium-light-control/test/start', { method: 'POST', body: JSON.stringify({ processId, ...payload }) })

export const stopAquariumTest = (processId) =>
  request('/aquarium-light-control/test/stop', { method: 'POST', body: JSON.stringify({ processId }) })

// Is `liveTest` (the live-metrics `test` field, process.ts's own
// broadcast - `{kind, label, templateId, profileType, profileId,
// startedAt, durationMs} | null`) the SAME target this particular
// button represents? Matches on the real id, not display text (two
// different rows can share a name, and every "profile" test of the
// same TYPE would otherwise look identical). `liveSpectrum` has no
// persisted id at all - matches on `kind` alone, since only one such
// editor is realistically tested at a time (Q3's own "one test,
// single user" scope).
export const isSameTestTarget = (liveTest, kind, id) => {
  if (!liveTest || liveTest.kind !== kind) return false
  if (kind === 'template') return liveTest.templateId === id
  if (kind === 'profile') return liveTest.profileType === id?.profileType && liveTest.profileId === id?.profileId
  return true // liveSpectrum
}

// While pushing a 50ms tick over the wire per Test would be needless
// traffic (AGENTS_TO_DO.md 2026-09-22 - "як показати рухому лінію, якщо
// прогонка на сервері"), the client doesn't need one: `startedAt`/
// `durationMs` (already in `liveTest`, process.ts's own live-metrics
// push) are enough to compute the SAME virtual minute the server's own
// fast timer is computing right now, using the exact formula it uses
// (`process.ts`'s own `startTest`, "profile" kind branch) - pure
// client-side interpolation from an already-known start time, same
// trick any client-side progress bar synced to a server timestamp uses.
// Only meaningful for `kind: "profile"` (a real time axis) - `template`/
// `liveSpectrum` are a single static spectrum, no "now" position to
// show. `active` is the caller's own already-computed "is MY OWN row/
// tab the one this test targets" (`isSameTestTarget`) - ticks a fast
// local clock (`useNow`) only while true, so a chart that ISN'T the one
// being tested doesn't re-render every 150ms for no reason.
export const useTestVirtualMinute = (liveTest, active) => {
  const isProfileTest = active && liveTest?.kind === 'profile'
  const nowMs = useNow(isProfileTest ? 150 : 60000)
  if (!isProfileTest) return null
  const progress = Math.min(1, Math.max(0, (nowMs - liveTest.startedAt) / liveTest.durationMs))
  return Math.min(1439, Math.floor(progress * 1440))
}

// The park component's own settings (AquariumFleetSettings.jsx; kept in its Dashboard card's `params`):
// - `aquariums` - [{ref, group}]: the connected ones in order; absent - every one the viewer may see. `ref` - core
//   GET /fleet `ref`: a local one's process id, "<system>/<key>" - a remote one, "<system>/*" - all a remote system has
//   (also before its first report);
// - `groups` - [{id, name}] in order; an aquarium with none - at the end;
// - `values` - the values shown (link.ts keys); `hide` - the parts switched off ("scenes", "forecasts", "works").

export const PARK_VALUES = ['temp', 'ph', 'o2', 'no3', 'ec', 'flow', 'nh4']
export const VALUE_NAMES = { temp: 'Temp', ph: 'pH', o2: 'O2', no3: 'NO3', ec: 'EC', flow: 'Flow', nh4: 'NH4' }
export const DEFAULT_VALUES = ['temp', 'ph', 'o2', 'no3']

const matches = (ref, o) => ref === o.ref || (o.remote && ref === `${o.processId}/*`)

/** The connected aquariums of `objects` (those the viewer may see), each with its group's id. */
export const connected = (objects, params) => {
  if (!params.aquariums) return objects.map((o) => ({ ...o, group: null }))
  const taken = new Set()
  return params.aquariums.flatMap(({ ref, group }) =>
    objects
      .filter((o) => !taken.has(o.ref) && matches(ref, o))
      .map((o) => {
        taken.add(o.ref)
        return { ...o, group: group ?? null }
      }),
  )
}

/** [{id, name, items}] in the groups' order, the ones with no group last; an empty group isn't shown. */
export const grouped = (items, groups = []) =>
  [...groups, { id: null, name: null }]
    .map((g) => ({ ...g, items: items.filter((o) => (groups.some((x) => x.id === o.group) ? o.group : null) === g.id) }))
    .filter((g) => g.items.length > 0)

const DAY_MS = 86_400_000

/** The next manual water test of an aquarium: {tests: ["KH"...], days} - those due first; null - none was made yet. */
export const nextTest = (o, now = Date.now()) => {
  const services = o.data?.processes.find((p) => p.kind === 'aquarium-control')?.metrics?.services
  const due = Object.entries(services?.lastTests ?? {})
    .filter(([name]) => services.testIntervals?.[name] > 0)
    .map(([name, x]) => ({ name, days: Math.max(0, (Date.parse(x.at) - now) / DAY_MS + services.testIntervals[name]) }))
    .sort((a, b) => a.days - b.days)
  // the ones of the same day go together
  return due.length === 0 ? null : { days: due[0].days, tests: due.filter((x) => x.days < due[0].days + 0.5).map((x) => x.name) }
}

// --- what to do: the problems of the log, the works and what is going to be a problem - one list, the most pressing first.
// A level - how soon a person has to act: by the worst of how bad it is and how little time is left.

export const LEVELS = ['urgent', 'soon', 'planned', 'later']
const SOON_DAYS = 14
const PLANNED_DAYS = 30
const levelOf = (bad, days) => {
  if (bad === 'error' || (days !== null && days < 1)) return 'urgent'
  if (bad === 'warning' || (days !== null && days <= SOON_DAYS)) return 'soon'
  return days !== null && days <= PLANNED_DAYS ? 'planned' : 'later'
}

/**
 * [{key, kind: "problem" | "work" | "forecast", o, level, bad, days, title, detail, since, taken, problems, item}] - sorted:
 * the level, then the errors, then the time left (a problem - already here), then the longest waiting. A problem with a
 * work about the same (link.ts `codes`) is that work's line. `problems` - the ids of its problems, taken together with it.
 */
export const todo = (objects, { forecasts = true } = {}) =>
  objects
    .flatMap((o) => {
      const works = o.tasks.map((w) => {
        const same = o.issues.filter((i) => w.codes?.includes(i.code))
        const bad = w.zone === 'error' || same.some((i) => i.type === 'error') ? 'error' : w.zone || same.length > 0 ? 'warning' : null
        return { kind: 'work', id: w.id, bad, days: w.days ?? null, title: w.title, detail: w.detail, since: null, taken: w.taken ?? same.find((i) => i.taken)?.taken ?? null, same, item: w }
      })
      const told = new Set(works.flatMap((w) => w.same))
      const problems = o.issues
        .filter((i) => !told.has(i))
        .map((i) => ({ kind: 'problem', id: `${i.processId ?? ''}:${i.code}`, bad: i.type, days: null, title: i, detail: null, since: i.since, taken: i.taken ?? null, same: [i], item: i }))
      const ahead = forecasts ? o.forecasts.map((f) => ({ kind: 'forecast', id: f.id, bad: null, days: f.days, title: f.title, detail: f.detail, since: null, taken: null, same: [], item: f })) : []
      return [...problems, ...works, ...ahead].map(({ same, ...x }) => ({
        ...x,
        o,
        key: `${o.ref}:${x.kind}:${x.id}`,
        level: levelOf(x.bad, x.days),
        problems: same.map((i) => i.problemId).filter((id) => id != null),
      }))
    })
    .sort((a, b) => {
      const time = (x) => x.days ?? (x.kind === 'problem' ? 0 : Infinity)
      const [ta, tb] = [time(a), time(b)]
      return (
        LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) ||
        Number(b.bad === 'error') - Number(a.bad === 'error') ||
        (ta === tb ? 0 : ta - tb) ||
        String(a.since ?? '').localeCompare(String(b.since ?? ''))
      )
    })

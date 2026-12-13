// Whether two JSON values are the same regardless of the objects' key
// order - Postgres jsonb returns keys in its own order, so comparing
// JSON.stringify of a saved config with a local copy is not reliable.
export const sameValue = (a, b) => {
  if (a === b) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => sameValue(x, b[i]))
  // a missing key and an undefined one are the same (JSON drops undefined)
  const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => a[k] !== undefined || b[k] !== undefined))
  return [...keys].every((k) => sameValue(a[k], b[k]))
}

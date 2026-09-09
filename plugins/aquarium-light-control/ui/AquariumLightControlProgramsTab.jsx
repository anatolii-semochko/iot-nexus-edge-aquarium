import React, { useEffect, useMemo, useState } from 'react'
import {
  CAlert,
  CButton,
  CCol,
  CFormInput,
  CFormSelect,
  CListGroup,
  CListGroupItem,
  CRow,
  CSpinner,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { request } from 'src/api/client'

const MINUTES_PER_DAY = 1440

const minuteToHHMM = (minute) => {
  const h = Math.floor(minute / 60) % 24
  const m = minute % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// Moves boundary `i` (the shared edge between periods[i-1] and
// periods[i]) to `value`, clamped so neither neighbor drops below
// `minDuration` - the AGENTS_TO_DO.md Q&A's own "мінімальна тривалість
// періоду... не менше кроку сітки Power Curves" rule. `i` ranges 1..
// periods.length-1 (boundary 0 is always minute 0, boundary N is always
// 1440 - the day's own fixed edges, per "День повністю заповнений
// періодами", never independently editable).
const moveBoundary = (periods, i, value, minDuration) => {
  const lowerLimit = periods[i - 1].start + minDuration
  const upperLimit = periods[i].end - minDuration
  const clamped = Math.min(Math.max(value, lowerLimit), upperLimit)
  return periods.map((p, idx) => {
    if (idx === i - 1) return { ...p, end: clamped }
    if (idx === i) return { ...p, start: clamped }
    return p
  })
}

const periodAtMinute = (periods, minute) =>
  periods.find((p) => minute >= p.start && minute < p.end) ?? periods[periods.length - 1]

// Per-channel Watts at a given curve cell, given whichever period's
// Light Profile is active at that moment - same formula process.ts's
// own main-channel loop already uses (`targetW = spectrumPercent/100 *
// basePower`), with the Power Curve's own instantaneous value standing
// in for "basePower" (this project's own architecture decision, step 2:
// a curve says "how much power total right now", the active profile
// says "how that splits across channels").
const channelWattsAtCell = (period, profilesById, mainChannels, curvePowerAtCell) => {
  const profile = period.lightProfileId != null ? profilesById[period.lightProfileId] : null
  return mainChannels.map((ch, i) => {
    if (!ch.enabled || !profile) return 0
    const spectrum = profile.channel_spectrum?.[i] ?? 0
    return (spectrum / 100) * curvePowerAtCell
  })
}

const hexToRgb = (hex) => {
  const clean = (hex || '#000000').replace('#', '')
  const n = parseInt(clean, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// Color/brightness formula (AGENTS_TO_DO.md 2026-09-01 Q&A, point 4) -
// additive light mixing (physically right for LED channels - they add
// light, they don't occlude each other like opaque paint layers would):
// each channel contributes its own color at an opacity proportional to
// its OWN current Watts relative to a SHARED reference - "фізично
// найпотужніший канал визначає максимальне значення" - the single most
// powerful ENABLED channel's own `maxPowerWatts`, used as the "100%
// opaque" ceiling for every channel, not each channel's own individual
// max. High color accuracy is explicitly not the goal here ("тут висока
// відповідність кольору не є важливою") - this is a rough at-a-glance
// preview for editing a program, not a colorimetric render.
const mixCellColor = (channelWatts, mainChannels, referenceMax) => {
  let r = 0
  let g = 0
  let b = 0
  mainChannels.forEach((ch, i) => {
    if (!ch.enabled) return
    const alpha = referenceMax > 0 ? Math.min(channelWatts[i] / referenceMax, 1) : 0
    const [cr, cg, cb] = hexToRgb(ch.color)
    r += cr * alpha
    g += cg * alpha
    b += cb * alpha
  })
  return `rgb(${Math.min(255, Math.round(r))}, ${Math.min(255, Math.round(g))}, ${Math.min(255, Math.round(b))})`
}

// Sum of every channel's own Watts across the whole day, cell by cell -
// "Total" now means the REAL commanded total (sum of per-channel
// targets, matching process.ts's own `totalPowerW`), not just the
// curve's raw value - those differ whenever a Light Profile's spectrum
// percentages don't happen to sum to 100. Plant Wh is the same sum
// restricted to `isPlant` channels - finally computable now that a
// Program pairs a Power Curve with a real per-period Light Profile
// (AGENTS_TO_DO.md's own long-deferred note, steps 3-4/5 entries).
const computeProgramMetrics = (periods, curve, mainChannels, profilesById) => {
  if (!curve) return { totalWh: 0, plantWh: 0 }
  const hours = curve.step_minutes / 60
  let totalWh = 0
  let plantWh = 0
  curve.points.forEach((point) => {
    const period = periodAtMinute(periods, point.minute)
    const watts = channelWattsAtCell(period, profilesById, mainChannels, point.powerWatts)
    mainChannels.forEach((ch, i) => {
      totalWh += watts[i] * hours
      if (ch.isPlant) plantWh += watts[i] * hours
    })
  })
  return { totalWh, plantWh }
}

// The Program's own daily diagram ("Візуалізація добової блок-
// діаграми", AGENTS_TO_DO.md 2026-09-01 Light Program Editor roadmap
// step 7) - three layers over the same 0-1440 horizontal axis:
// 1. A colored band, one rect per Power Curve grid cell, additive-mixed
//    per `mixCellColor` above - "Діаграма підсвічується градуально по
//    горизонталі очікуваним кольором і яскравістю".
// 2. The selected Power Curve's own smoothed line on top ("На діаграмі
//    повинна бути вибрана крива потужності") - same quadratic-bezier-
//    through-midpoints smoothing AquariumLightControlPowerCurvesTab.jsx's
//    own Viewer mode uses, duplicated here rather than shared since
//    each tab's diagram is meant to stand alone.
// 3. Dotted vertical lines at period boundaries ("Блоки розділені
//    пунктирною лінією").
const ProgramDiagram = ({ periods, curve, mainChannels, profilesById }) => {
  const width = 600
  const height = 150
  const bandHeight = 24
  const curveTop = bandHeight + 6
  const curveHeight = height - curveTop - 8
  const sortedPoints = [...curve.points].sort((a, b) => a.minute - b.minute)
  const maxPower = Math.max(...sortedPoints.map((p) => p.powerWatts), 1)
  const referenceMax = Math.max(...mainChannels.filter((c) => c.enabled).map((c) => c.maxPowerWatts ?? 0), 1)

  const x = (minute) => (minute / MINUTES_PER_DAY) * width
  const y = (power) => curveTop + curveHeight - (power / maxPower) * curveHeight
  const cellWidth = width / sortedPoints.length

  const centered = sortedPoints.map((p) => ({ minute: p.minute + curve.step_minutes / 2, powerWatts: p.powerWatts }))
  const first = centered[0]
  const last = centered[centered.length - 1]
  const extended = [
    { minute: last.minute - MINUTES_PER_DAY, powerWatts: last.powerWatts },
    ...centered,
    { minute: first.minute + MINUTES_PER_DAY, powerWatts: first.powerWatts },
  ]
  const coords = extended.map((p) => [x(p.minute), y(p.powerWatts)])
  let path = `M ${coords[0][0]},${coords[0][1]}`
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]
    const [cx, cy] = coords[i]
    path += ` Q ${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`
  }
  path += ` L ${coords[coords.length - 1][0]},${coords[coords.length - 1][1]}`

  const sortedPeriods = [...periods].sort((a, b) => a.start - b.start)

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ background: '#000' }}>
      {sortedPoints.map((p) => {
        const period = periodAtMinute(sortedPeriods, p.minute)
        const watts = channelWattsAtCell(period, profilesById, mainChannels, p.powerWatts)
        return (
          <rect
            key={p.minute}
            x={x(p.minute)}
            y={0}
            width={cellWidth + 0.5}
            height={bandHeight}
            fill={mixCellColor(watts, mainChannels, referenceMax)}
          />
        )
      })}
      {[0, 6, 12, 18, 24].map((h) => (
        <line
          key={h}
          x1={x(h * 60)}
          y1={bandHeight}
          x2={x(h * 60)}
          y2={height}
          stroke="var(--cui-border-color, #444)"
          strokeWidth={1}
          strokeOpacity={0.3}
        />
      ))}
      {sortedPeriods.slice(1).map((p) => (
        <line
          key={p.start}
          x1={x(p.start)}
          y1={0}
          x2={x(p.start)}
          y2={height}
          stroke="#fff"
          strokeWidth={1}
          strokeDasharray="3,3"
          strokeOpacity={0.6}
        />
      ))}
      <clipPath id="program-diagram-clip">
        <rect x={0} y={curveTop} width={width} height={curveHeight} />
      </clipPath>
      <g clipPath="url(#program-diagram-clip)">
        <path d={path} fill="none" stroke="#fff" strokeWidth={2} strokeOpacity={0.85} />
      </g>
      {[0, 6, 12, 18, 24].map((h) => (
        <text key={h} x={x(h * 60) + 2} y={height - 2} fontSize={9} fill="#aaa">
          {h}:00
        </text>
      ))}
    </svg>
  )
}

// "Programs" tab ("Редактор програм", AGENTS_TO_DO.md 2026-09-01 Light
// Program Editor roadmap) - step 5 built the entity/CRUD (name, Power
// Curve, is_active); step 6 added the period table (start/template/
// end/order/remove, the "Add Period" edge-case logic); step 7 (this
// pass) adds the daily diagram and the Plant/Total Wh metrics the
// original spec asked for back at the Power Curves tab, deferred there
// since a standalone curve had no notion of which Light Profile is
// active when - a Program finally provides that pairing.
const AquariumLightControlProgramsTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)

  const [programs, setPrograms] = useState(null)
  const [curves, setCurves] = useState(null)
  const [profiles, setProfiles] = useState(null)
  const [error, setError] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)

  const reload = () =>
    request('/light-programs')
      .then(setPrograms)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request('/power-curves').then(setCurves)
    request('/light-templates').then(setProfiles)
  }, [])

  const profilesById = useMemo(() => {
    const map = {}
    ;(profiles ?? []).forEach((p) => {
      map[p.id] = p
    })
    return map
  }, [profiles])

  const startEdit = (program) => {
    setEditingId(program.id)
    setDraft({
      name: program.name,
      powerCurveId: program.power_curve_id,
      periods: [...program.periods].sort((a, b) => a.start - b.start),
    })
  }

  const startNew = () => {
    setEditingId('new')
    setDraft({
      name: '',
      powerCurveId: curves?.[0]?.id ?? null,
      periods: [{ start: 0, end: 1440, lightProfileId: null }],
    })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setDraft(null)
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      if (editingId === 'new') {
        await request('/light-programs', { method: 'POST', body: JSON.stringify(draft) })
      } else {
        await request(`/light-programs/${editingId}`, { method: 'PATCH', body: JSON.stringify(draft) })
      }
      cancelEdit()
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id) => {
    setBusy(true)
    setError(null)
    try {
      await request(`/light-programs/${id}`, { method: 'DELETE' })
      if (editingId === id) cancelEdit()
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // "Delete-кнопка просто disabled з тултипом (чому)" (AGENTS_TO_DO.md
  // delete-protection Q&A) - proactive UI half of the guards api.ts
  // already enforces server-side. Nothing else references a Program, so
  // only the two guards already on the object itself apply here.
  const deleteBlockReason = (p) => {
    if (p.is_active) return "Cannot delete the active program - set a different one active first"
    if (programs.length <= 1) return "Cannot delete the last remaining program"
    return null
  }

  const setActive = async (id) => {
    setBusy(true)
    setError(null)
    try {
      await request(`/light-programs/${id}/set-active`, { method: 'POST' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const minDuration = curves?.find((c) => c.id === draft?.powerCurveId)?.step_minutes ?? 30
  const draftCurve = curves?.find((c) => c.id === draft?.powerCurveId)

  const setPeriodBoundary = (boundaryIndex, value) => {
    setDraft({ ...draft, periods: moveBoundary(draft.periods, boundaryIndex, value, minDuration) })
  }

  const setPeriodProfile = (i, lightProfileId) => {
    setDraft({
      ...draft,
      periods: draft.periods.map((p, idx) => (idx === i ? { ...p, lightProfileId } : p)),
    })
  }

  const swapOrder = (i, direction) => {
    const j = i + direction
    if (j < 0 || j >= draft.periods.length) return
    const periods = [...draft.periods]
    const tmp = periods[i].lightProfileId
    periods[i] = { ...periods[i], lightProfileId: periods[j].lightProfileId }
    periods[j] = { ...periods[j], lightProfileId: tmp }
    setDraft({ ...draft, periods })
  }

  const removePeriod = (i) => {
    if (draft.periods.length <= 1) return
    const periods = [...draft.periods]
    if (i === periods.length - 1) {
      // Removing the last period - merge its time into the previous one
      periods[i - 1] = { ...periods[i - 1], end: periods[i].end }
    } else {
      // Otherwise merge into the following period
      periods[i + 1] = { ...periods[i + 1], start: periods[i].start }
    }
    periods.splice(i, 1)
    setDraft({ ...draft, periods })
  }

  const canAddPeriod = () => {
    const last = draft.periods[draft.periods.length - 1]
    return last.end - last.start >= 2 * minDuration
  }

  const addPeriod = () => {
    if (!canAddPeriod()) return
    const periods = [...draft.periods]
    const last = periods[periods.length - 1]
    const newBoundary = last.end - minDuration
    periods[periods.length - 1] = { ...last, end: newBoundary }
    periods.push({ start: newBoundary, end: last.end, lightProfileId: null })
    setDraft({ ...draft, periods })
  }

  const metrics = useMemo(
    () => (draft && draftCurve ? computeProgramMetrics(draft.periods, draftCurve, mainChannels, profilesById) : null),
    [draft, draftCurve, mainChannels, profilesById],
  )

  if (!programs || !curves || !profiles) return <CSpinner size="sm" />

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CRow>
        <CCol md={5}>
          <CListGroup>
            {programs.map((p) => (
              <CListGroupItem
                key={p.id}
                className="d-flex justify-content-between align-items-center"
                active={editingId === p.id}
                component="button"
                onClick={() => startEdit(p)}
              >
                <span>
                  {p.name}
                  {p.is_active && <span className="text-body-secondary small ms-2">(active)</span>}
                </span>
                <span className="text-body-secondary small">{p.periods.length} periods</span>
              </CListGroupItem>
            ))}
          </CListGroup>
          <CButton size="sm" variant="outline" color="secondary" className="mt-2" onClick={startNew}>
            Add program
          </CButton>
        </CCol>
        <CCol md={7}>
          {draft && (
            <div>
              <div className="mb-2 d-flex gap-2">
                <div className="flex-grow-1">
                  <div className="text-body-secondary small">Name</div>
                  <CFormInput size="sm" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                </div>
                <div>
                  <div className="text-body-secondary small">Power Curve</div>
                  <CFormSelect
                    size="sm"
                    value={draft.powerCurveId ?? ''}
                    onChange={(e) => setDraft({ ...draft, powerCurveId: Number(e.target.value) })}
                  >
                    {curves.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </CFormSelect>
                </div>
              </div>

              {draftCurve && (
                <>
                  <ProgramDiagram
                    periods={draft.periods}
                    curve={draftCurve}
                    mainChannels={mainChannels}
                    profilesById={profilesById}
                  />
                  <div className="mb-2 mt-1">
                    {hasPlantChannels && metrics && (
                      <div>
                        <span className="text-body-secondary small">Plant: </span>
                        <span style={{ fontWeight: 600 }}>{metrics.plantWh.toFixed(0)} Wh</span>
                        {metrics.totalWh > 0 && (
                          <span className="text-body-secondary small">
                            {' '}
                            ({((metrics.plantWh / metrics.totalWh) * 100).toFixed(1)}%)
                          </span>
                        )}
                      </div>
                    )}
                    {metrics && (
                      <div>
                        <span className="text-body-secondary small">Total: </span>
                        <span style={{ fontWeight: 600 }}>{metrics.totalWh.toFixed(0)} Wh</span>
                      </div>
                    )}
                  </div>
                </>
              )}

              <CTable hover responsive small className="mb-2">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell>Start</CTableHeaderCell>
                    <CTableHeaderCell>Template</CTableHeaderCell>
                    <CTableHeaderCell>End</CTableHeaderCell>
                    <CTableHeaderCell>Order</CTableHeaderCell>
                    <CTableHeaderCell></CTableHeaderCell>
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {draft.periods.map((period, i) => (
                    <CTableRow key={i}>
                      <CTableDataCell>
                        {i === 0 ? (
                          <span className="text-body-secondary">{minuteToHHMM(period.start)}</span>
                        ) : (
                          <div className="d-flex align-items-center gap-1">
                            <CButton size="sm" variant="outline" color="secondary" onClick={() => setPeriodBoundary(i, period.start - minDuration)}>
                              -
                            </CButton>
                            <span>{minuteToHHMM(period.start)}</span>
                            <CButton size="sm" variant="outline" color="secondary" onClick={() => setPeriodBoundary(i, period.start + minDuration)}>
                              +
                            </CButton>
                          </div>
                        )}
                      </CTableDataCell>
                      <CTableDataCell>
                        <CFormSelect
                          size="sm"
                          value={period.lightProfileId ?? ''}
                          onChange={(e) => setPeriodProfile(i, e.target.value ? Number(e.target.value) : null)}
                        >
                          <option value="">- (0W)</option>
                          {profiles.map((prof) => (
                            <option key={prof.id} value={prof.id}>
                              {prof.icon ? `${prof.icon} ` : ''}
                              {prof.name}
                            </option>
                          ))}
                        </CFormSelect>
                      </CTableDataCell>
                      <CTableDataCell>
                        {i === draft.periods.length - 1 ? (
                          <span className="text-body-secondary">{minuteToHHMM(period.end)}</span>
                        ) : (
                          <div className="d-flex align-items-center gap-1">
                            <CButton size="sm" variant="outline" color="secondary" onClick={() => setPeriodBoundary(i + 1, period.end - minDuration)}>
                              -
                            </CButton>
                            <span>{minuteToHHMM(period.end)}</span>
                            <CButton size="sm" variant="outline" color="secondary" onClick={() => setPeriodBoundary(i + 1, period.end + minDuration)}>
                              +
                            </CButton>
                          </div>
                        )}
                      </CTableDataCell>
                      <CTableDataCell>
                        <div className="d-flex gap-1">
                          <CButton size="sm" variant="ghost" disabled={i === 0} onClick={() => swapOrder(i, -1)}>
                            up
                          </CButton>
                          <CButton size="sm" variant="ghost" disabled={i === draft.periods.length - 1} onClick={() => swapOrder(i, 1)}>
                            down
                          </CButton>
                        </div>
                      </CTableDataCell>
                      <CTableDataCell>
                        <CButton
                          size="sm"
                          variant="ghost"
                          color="danger"
                          disabled={draft.periods.length <= 1}
                          onClick={() => removePeriod(i)}
                        >
                          Remove
                        </CButton>
                      </CTableDataCell>
                    </CTableRow>
                  ))}
                </CTableBody>
              </CTable>
              <CButton
                size="sm"
                variant="outline"
                color="secondary"
                className="w-100"
                disabled={!canAddPeriod()}
                title={!canAddPeriod() ? 'Move an earlier period boundary first - the last period is already at minimum length' : undefined}
                onClick={addPeriod}
              >
                Add Period
              </CButton>

              <div className="d-flex gap-2 mt-3">
                <CButton size="sm" color="success" disabled={busy} onClick={save}>
                  Save
                </CButton>
                <CButton size="sm" variant="outline" color="secondary" disabled={busy} onClick={cancelEdit}>
                  Cancel
                </CButton>
                {editingId !== 'new' && (
                  <>
                    <CButton size="sm" variant="outline" color="secondary" disabled={busy} onClick={() => setActive(editingId)}>
                      Set active
                    </CButton>
                    <CButton
                      size="sm"
                      variant="outline"
                      color="danger"
                      disabled={busy || Boolean(deleteBlockReason(programs.find((p) => p.id === editingId)))}
                      title={deleteBlockReason(programs.find((p) => p.id === editingId)) ?? undefined}
                      onClick={() => remove(editingId)}
                    >
                      Delete
                    </CButton>
                  </>
                )}
              </div>
            </div>
          )}
        </CCol>
      </CRow>
    </div>
  )
}

export default AquariumLightControlProgramsTab

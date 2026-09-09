import React, { useEffect, useMemo, useRef, useState } from 'react'
import { CAlert, CButton, CCol, CFormInput, CFormSelect, CListGroup, CListGroupItem, CRow, CSpinner } from '@coreui/react'
import { request } from 'src/api/client'

const STEP_OPTIONS = [5, 10, 15, 20, 30, 60]
const MINUTES_PER_DAY = 1440

const minuteToHHMM = (minute) => {
  const h = Math.floor(minute / 60) % 24
  const m = minute % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const generateGrid = (stepMinutes) => {
  const count = MINUTES_PER_DAY / stepMinutes
  return Array.from({ length: count }, (_, i) => i * stepMinutes)
}

// Evaluates a set of points as a step function (each point's value holds
// until the next point's minute) - the model these curves actually are
// now (AGENTS_TO_DO.md 2026-09-01 clarification: "фіксована кількість
// відрізків залежно від вибраного кроку", NOT a piecewise-linear curve
// through arbitrary points). Wraps past midnight - the last point's
// value holds through to the first point's own minute.
const stepValueAt = (points, minute) => {
  const sorted = [...points].sort((a, b) => a.minute - b.minute)
  let value = sorted[sorted.length - 1]?.powerWatts ?? 0
  for (const p of sorted) {
    if (p.minute <= minute) value = p.powerWatts
    else break
  }
  return value
}

// Resamples any point set onto a fresh even grid for `stepMinutes` -
// used both when the step selector changes (regenerate the curve at the
// new resolution) and defensively when loading a curve that predates
// this dense-grid model (this project's own seeded "Default" curve was
// created with step 3's sparse 2-point model).
const resampleToGrid = (points, stepMinutes) =>
  generateGrid(stepMinutes).map((minute) => ({ minute, powerWatts: stepValueAt(points, minute) }))

// Sum of each segment's power over its own duration - Power(W) x hours
// = Wh directly. Segments are contiguous and cover the full day exactly
// (by construction, `points.length === 1440/stepMinutes`), so this is a
// plain sum, no interpolation/wrap-segment math needed anymore.
const computeTotalWh = (points, stepMinutes) =>
  points.reduce((sum, p) => sum + p.powerWatts * (stepMinutes / 60), 0)

// Smoothed read-only preview (steps 3-4 split, AGENTS_TO_DO.md
// 2026-09-01 - "в режимі в'ювера можемо показати з закругленими
// кутами") - quadratic-bezier-through-midpoints smoothing, a standard
// lightweight technique (no charting library, same approach
// WeatherControlPanel.jsx's own zone diagram already uses). Each
// segment's OWN center (minute + step/2) is treated as its value's true
// time position - two phantom points (last segment shifted a day
// earlier, first segment shifted a day later) give the smoothing
// correct curvature right at the midnight edges, since the curve is
// cyclic (the day repeats), then get clipped back to the visible range.
const CurveViewer = ({ points, stepMinutes }) => {
  const width = 600
  const height = 110
  const padding = 8
  const maxPower = Math.max(...points.map((p) => p.powerWatts), 1)

  const x = (minute) => (minute / MINUTES_PER_DAY) * width
  const y = (power) => height - padding - (power / maxPower) * (height - 2 * padding)

  const centered = points.map((p) => ({ minute: p.minute + stepMinutes / 2, powerWatts: p.powerWatts }))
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
    const midX = (px + cx) / 2
    const midY = (py + cy) / 2
    path += ` Q ${px},${py} ${midX},${midY}`
  }
  path += ` L ${coords[coords.length - 1][0]},${coords[coords.length - 1][1]}`

  return (
    <svg
      width="100%"
      viewBox={`0 0 ${width} ${height}`}
      style={{ background: 'var(--cui-tertiary-bg)' }}
      // Clip to the visible day - the phantom wrap points extend past
      // both edges purely to steer the spline's curvature, they're not
      // meant to be seen themselves.
    >
      <clipPath id="curve-viewer-clip">
        <rect x={0} y={0} width={width} height={height} />
      </clipPath>
      {[0, 6, 12, 18, 24].map((h) => (
        <g key={h}>
          <line x1={x(h * 60)} y1={0} x2={x(h * 60)} y2={height} stroke="var(--cui-border-color)" strokeWidth={1} strokeOpacity={0.35} />
          <text x={x(h * 60) + 2} y={height - 2} fontSize={9} fill="var(--cui-secondary-color)">
            {h}:00
          </text>
        </g>
      ))}
      <g clipPath="url(#curve-viewer-clip)">
        <path d={`${path} L ${width},${height} L 0,${height} Z`} fill="var(--cui-primary)" fillOpacity={0.12} stroke="none" />
        <path d={path} fill="none" stroke="var(--cui-primary)" strokeWidth={2} />
      </g>
    </svg>
  )
}

// Draggable equalizer editor (AGENTS_TO_DO.md 2026-09-01 - "Хотілось би
// мати можливість кожну точку тягнути вверх-вниз, як на еквалайзері" /
// "еквалайзер-редактор в широкому блоці з горизонтальним скролінгом в
// парент блоці") - fixed-width bars (not percentage/viewBox-scaled like
// the viewer - at up to 288 bars this is meant to overflow and scroll,
// not compress to fit), one drag target per segment. Vertical drag range
// is 0..maxPower, `maxPower` fixed (not auto-scaled to current data) so
// the scale doesn't shift under the user's cursor mid-drag - the sum of
// every enabled main channel's own `maxPowerWatts` (the system's real
// physical ceiling) is what the caller passes in.
const EqualizerEditor = ({ points, stepMinutes, maxPower, onChange }) => {
  const barWidth = 18
  const gap = 3
  const height = 180
  const width = points.length * (barWidth + gap)
  const svgRef = useRef(null)
  const [dragIndex, setDragIndex] = useState(null)

  const y = (power) => height - (Math.min(power, maxPower) / maxPower) * height
  const powerFromClientY = (clientY) => {
    const rect = svgRef.current.getBoundingClientRect()
    const relY = Math.min(Math.max(clientY - rect.top, 0), height)
    return Math.round((((height - relY) / height) * maxPower) * 2) / 2
  }

  const startDrag = (i, e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragIndex(i)
    onChange(i, powerFromClientY(e.clientY))
  }
  const moveDrag = (i, e) => {
    if (dragIndex !== i) return
    onChange(i, powerFromClientY(e.clientY))
  }
  const endDrag = () => setDragIndex(null)

  return (
    <div style={{ overflowX: 'auto', background: 'var(--cui-tertiary-bg)' }}>
      <svg ref={svgRef} width={width} height={height + 16} style={{ display: 'block' }}>
        {points.map((p, i) => {
          const showHourLabel = p.minute % 60 === 0
          const bx = i * (barWidth + gap)
          return (
            <g key={p.minute}>
              {showHourLabel && (
                <text x={bx} y={height + 12} fontSize={9} fill="var(--cui-secondary-color)">
                  {minuteToHHMM(p.minute)}
                </text>
              )}
              <rect
                x={bx}
                y={y(p.powerWatts)}
                width={barWidth}
                height={height - y(p.powerWatts)}
                rx={2}
                fill={dragIndex === i ? 'var(--cui-primary)' : 'var(--cui-primary)'}
                fillOpacity={dragIndex === i ? 1 : 0.75}
                style={{ pointerEvents: 'none' }}
              />
              <rect
                x={bx}
                y={0}
                width={barWidth}
                height={height}
                fill="transparent"
                style={{ cursor: 'ns-resize', touchAction: 'none' }}
                onPointerDown={(e) => startDrag(i, e)}
                onPointerMove={(e) => moveDrag(i, e)}
                onPointerUp={endDrag}
              />
            </g>
          )
        })}
      </svg>
      {dragIndex !== null && (
        <div className="text-body-secondary small px-1">
          {minuteToHHMM(points[dragIndex].minute)} - {points[dragIndex].powerWatts.toFixed(1)}W
        </div>
      )}
    </div>
  )
}

// "Power Curves" tab ("Часово-Рівневий темплейт", AGENTS_TO_DO.md
// 2026-09-01 Light Program Editor roadmap) - one of the three "flagship"
// editors (Light Profiles / Power Curves / Programs), planned for reuse
// on the Dashboard later, so this one gets real design attention rather
// than a bare CRUD form. Points are a fixed-size, evenly-spaced array
// (`length === 1440/stepMinutes`, "Максимум 24*60/5=288 відрізків.
// Мінімум - 24" - the user's own words) - an equalizer's worth of bands,
// not arbitrary freeform points. Changing the step resamples the curve
// via `resampleToGrid` (reads the OLD data as a step function, samples
// it onto the new grid) - existing shape survives a resolution change.
//
// No Plant/Total Wh breakdown here (an earlier pass had one, wired to a
// "preview against a Light Profile" hack) - correctly walked back:
// %Plant genuinely needs to know which Light Profile is active when,
// and a standalone Power Curve has no such notion until a Program
// exists (step 5, not built yet) to pair the two. Total Wh stays - it's
// self-contained, no Light Profile needed.
const AquariumLightControlPowerCurvesTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100

  const [curves, setCurves] = useState(null)
  const [programs, setPrograms] = useState(null)
  const [error, setError] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [mode, setMode] = useState('viewer')
  const [busy, setBusy] = useState(false)

  const reload = () =>
    request('/power-curves')
      .then(setCurves)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request('/light-programs').then(setPrograms)
  }, [])

  // "Delete-кнопка просто disabled з тултипом (чому)" (AGENTS_TO_DO.md
  // delete-protection Q&A) - proactive UI half of the guards api.ts
  // already enforces server-side.
  const deleteBlockReason = (c) => {
    if (curves.length <= 1) return "Cannot delete the last remaining power curve"
    const usedBy = programs?.find((p) => p.power_curve_id === c.id)
    if (usedBy) return `Used by Program "${usedBy.name}" - assign it a different curve first`
    return null
  }

  const startEdit = (curve) => {
    setEditingId(curve.id)
    setMode('viewer')
    setDraft({ name: curve.name, stepMinutes: curve.step_minutes, points: resampleToGrid(curve.points, curve.step_minutes) })
  }

  const startNew = () => {
    setEditingId('new')
    setMode('viewer')
    setDraft({ name: '', stepMinutes: 30, points: generateGrid(30).map((minute) => ({ minute, powerWatts: 0 })) })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setDraft(null)
  }

  const changeStep = (stepMinutes) => {
    setDraft({ ...draft, stepMinutes, points: resampleToGrid(draft.points, stepMinutes) })
  }

  const updatePointPower = (i, powerWatts) => {
    setDraft({ ...draft, points: draft.points.map((p, idx) => (idx === i ? { ...p, powerWatts } : p)) })
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      if (editingId === 'new') {
        await request('/power-curves', { method: 'POST', body: JSON.stringify(draft) })
      } else {
        await request(`/power-curves/${editingId}`, { method: 'PATCH', body: JSON.stringify(draft) })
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
      await request(`/power-curves/${id}`, { method: 'DELETE' })
      if (editingId === id) cancelEdit()
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const draftTotalWh = useMemo(
    () => (draft ? computeTotalWh(draft.points, draft.stepMinutes) : 0),
    [draft],
  )

  if (!curves || !programs) return <CSpinner size="sm" />

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CRow>
        <CCol md={5}>
          <CListGroup>
            {curves.map((c) => (
              <CListGroupItem
                key={c.id}
                className="d-flex justify-content-between align-items-center"
                active={editingId === c.id}
                component="button"
                onClick={() => startEdit(c)}
              >
                <span>{c.name}</span>
                <span className="text-body-secondary small">
                  {computeTotalWh(resampleToGrid(c.points, c.step_minutes), c.step_minutes).toFixed(0)}Wh
                </span>
              </CListGroupItem>
            ))}
          </CListGroup>
          <CButton size="sm" variant="outline" color="secondary" className="mt-2" onClick={startNew}>
            Add power curve
          </CButton>
        </CCol>
        <CCol md={7}>
          {draft && (
            <div>
              <div className="mb-2 d-flex gap-2 align-items-end">
                <div className="flex-grow-1">
                  <div className="text-body-secondary small">Name</div>
                  <CFormInput size="sm" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                </div>
                <div>
                  <div className="text-body-secondary small">Step</div>
                  <CFormSelect size="sm" value={draft.stepMinutes} onChange={(e) => changeStep(Number(e.target.value))}>
                    {STEP_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m} min
                      </option>
                    ))}
                  </CFormSelect>
                </div>
                <div className="btn-group">
                  <CButton
                    size="sm"
                    color="secondary"
                    variant={mode === 'viewer' ? undefined : 'outline'}
                    onClick={() => setMode('viewer')}
                  >
                    Viewer
                  </CButton>
                  <CButton
                    size="sm"
                    color="secondary"
                    variant={mode === 'editor' ? undefined : 'outline'}
                    onClick={() => setMode('editor')}
                  >
                    Editor
                  </CButton>
                </div>
              </div>

              <div className="mb-2">
                <span className="text-body-secondary small">Total: </span>
                <span style={{ fontWeight: 600 }}>{draftTotalWh.toFixed(0)}Wh</span>
              </div>

              {mode === 'viewer' ? (
                <CurveViewer points={draft.points} stepMinutes={draft.stepMinutes} />
              ) : (
                <EqualizerEditor
                  points={draft.points}
                  stepMinutes={draft.stepMinutes}
                  maxPower={maxPower}
                  onChange={updatePointPower}
                />
              )}

              <div className="d-flex gap-2 mt-3">
                <CButton size="sm" color="success" disabled={busy} onClick={save}>
                  Save
                </CButton>
                <CButton size="sm" variant="outline" color="secondary" disabled={busy} onClick={cancelEdit}>
                  Cancel
                </CButton>
                {editingId !== 'new' && (
                  <CButton
                    size="sm"
                    variant="outline"
                    color="danger"
                    disabled={busy || Boolean(deleteBlockReason(curves.find((c) => c.id === editingId)))}
                    title={deleteBlockReason(curves.find((c) => c.id === editingId)) ?? undefined}
                    onClick={() => remove(editingId)}
                  >
                    Delete
                  </CButton>
                )}
              </div>
            </div>
          )}
        </CCol>
      </CRow>
    </div>
  )
}

export default AquariumLightControlPowerCurvesTab

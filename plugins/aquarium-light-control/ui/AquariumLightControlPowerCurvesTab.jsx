import React, { useEffect, useState } from 'react'
import {
  CAlert,
  CBadge,
  CButton,
  CCol,
  CFormInput,
  CFormSelect,
  CFormTextarea,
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
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import { NarrowFields, WIDE_ONLY, cx } from 'src/components/table/narrow'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import DefaultToggle from './DefaultToggle'
import AquariumPowerCurvePreview from './AquariumPowerCurvePreview'
import AquariumProfileChart from './AquariumProfileChart'
import AquariumTestStopButton from './AquariumTestStopButton'
import { cellEnergyHours, curveShapeOfPoints, resampleToGrid } from '../curveShape.ts'
import {
  TEST_DURATION_OPTIONS_SEC,
  DEFAULT_TEST_DURATION_SEC,
  startAquariumTest,
  stopAquariumTest,
  isSameTestTarget,
  useTestVirtualMinute,
} from './aquariumTest'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-light-control')

const STEP_OPTIONS = [1, 5, 10, 15, 20, 30, 60]
// Same discrete zoom selector as `AquariumLightControlProgramsTab.jsx`'s
// own (AGENTS_TO_DO.md 2026-09-15 - "незручно редагувати малі
// інтервали (хв)... селектор масштабу, як в Day Profiles") - a small
// step (1-5 min) packs up to 1440 cells into one fixed-width chart,
// making individual cells too narrow to grab/drag precisely in Editor
// mode. `AquariumProfileChart`'s own `width = containerWidth * zoom`
// convention (its top-of-file comment) already supports this - Day
// Curves just never exposed a control for it.
const ZOOM_OPTIONS = [1, 2, 4, 8, 16]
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

// `resampleToGrid` (curveShape.ts) re-grids a curve when the step
// selector changes, and defensively on load for a curve that predates
// this dense-grid model (this project's own seeded "Default" curve was
// created with step 3's sparse 2-point model) - it reads the old points
// as a step function, so the existing shape survives a resolution change.

// Wh the curve really delivers over the day at its own native power -
// integrated from the curve the process drives for this Smooth/Raw
// method (curveShape.ts, AGENTS_TO_DO.md 2026-10-05), not a plain
// `watts * step` sum: a smooth cell next to a 0W stretch gives part of
// its area to the ramp.
const computeTotalWh = (points, stepMinutes, calcMethod) => {
  const hours = cellEnergyHours(curveShapeOfPoints(points, stepMinutes, calcMethod))
  return resampleToGrid(points, stepMinutes).reduce((sum, p, k) => sum + p.powerWatts * hours[k], 0)
}

const emptyDraft = () => ({
  name: '',
  description: '',
  stepMinutes: 30,
  points: generateGrid(30).map((minute) => ({ minute, powerWatts: 0 })),
  calcMethod: 'raw',
  zoom: 1,
})

const draftFromRow = (c) => ({
  name: c.name,
  description: c.description ?? '',
  stepMinutes: c.step_minutes,
  points: resampleToGrid(c.points, c.step_minutes),
  calcMethod: c.calc_method,
  zoom: 1,
})

// "Power Curves" tab ("Часово-Рівневий темплейт", AGENTS_TO_DO.md
// 2026-09-01 Light Program Editor roadmap) - one of the three "flagship"
// editors (Light Profiles / Power Curves / Programs), planned for reuse
// on the Dashboard later, so this one gets real design attention rather
// than a bare CRUD form. Points are a fixed-size, evenly-spaced array
// (`length === 1440/stepMinutes`, "Максимум 24*60/5=288 відрізків.
// Мінімум - 24" - the user's own words, though the max grew to
// 24*60/1=1440 once a 1min step was added, AGENTS_TO_DO.md 2026-09-10
// - "Додай до кроків Power Curves крок 1хв") - an equalizer's worth of
// bands, not arbitrary freeform points. Changing the step resamples the curve
// via `resampleToGrid` (reads the OLD data as a step function, samples
// it onto the new grid) - existing shape survives a resolution change.
//
// No Plant/Total Wh breakdown here (an earlier pass had one, wired to a
// "preview against a Light Profile" hack) - correctly walked back:
// %Plant genuinely needs to know which Light Profile is active when,
// and a standalone Power Curve has no such notion until a Program
// exists to pair the two. Total Wh stays - it's self-contained, no
// Light Profile needed.
//
// Table-with-expandable-rows redesign (AGENTS_TO_DO.md 2026-09-04) -
// same per-row `drafts` (keyed by id) pattern as
// AquariumLightControlTemplatesTab.jsx, so more than one curve can be
// mid-edit at once; the expanded row is this same editor, just full
// width instead of in a side column.
//
// No separate Viewer mode (removed 2026-09-15, AGENTS_TO_DO.md - "viewer
// і editor мають однаковий вигляд... видали переключатель Viewer/Editor")
// - `AquariumProfileChart`'s own Editor overlay renders the identical
// red-line/fill the Viewer did, the only difference being the
// draggable rects and the border that marks them, so a separate Viewer
// mode bought nothing here and just added a click before every edit.
// `AquariumProfileChart` always gets `mode="editor"` now.
const AquariumLightControlPowerCurvesTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100

  const [curves, setCurves] = useState(null)
  const [programs, setPrograms] = useState(null)
  // Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - a Day Curve has no
  // spectrum of its own, so Test needs a Spectrum Profile to pair with:
  // the DEFAULT one for the list row's own Play button ("у нас завжди
  // один такий є вибраний"), or the editor's own selector for a chosen
  // one.
  const [templates, setTemplates] = useState(null)
  const defaultTemplate = templates?.find((t) => t.is_default)
  const live = useProcessLiveState(process.id)
  const liveTest = live.metrics?.test ?? process.metrics?.test ?? null
  // Virtual-clock position for the accelerated-Test yellow line
  // (AGENTS_TO_DO.md 2026-09-22) - computed ONCE here at the component's
  // own top level (ticks fast only while a `dailyCurve` test is running
  // AT ALL, regardless of which specific row) rather than per-editor
  // inside `renderEditor` below, which is called a variable number of
  // times depending on how many rows happen to be expanded - a hook
  // can't live inside that (Rules of Hooks). Each editor decides for
  // itself, as a plain value (not a hook call), whether THIS row is the
  // one to actually show it on (`isTestingThis` below).
  const testVirtualMinute = useTestVirtualMinute(liveTest, liveTest?.profileType === 'dailyCurve')
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)
  // { id, minute, powerWatts } | null - which row's chart cell is
  // currently being dragged (editor mode, `AquariumProfileChart`'s own
  // `onDragChange`), lifted up here rather than kept as that
  // component's own local state, so the value can be shown in the
  // fixed header row next to "Total:" instead of a block that appears/
  // disappears below the chart, shifting Save/Cancel up and down under
  // the cursor (AGENTS_TO_DO.md 2026-09-04 - "все знизу скаче вниз-
  // вверх"). Single shared slot is fine - only one row can be dragged
  // at a time - tagged with `id` so each row's own header only reacts
  // to its own drag.
  const [dragInfo, setDragInfo] = useState(null)

  const reload = () =>
    request(`/power-curves?processId=${process.id}`)
      .then(setCurves)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request(`/light-programs?processId=${process.id}`).then(setPrograms)
    request(`/light-templates?processId=${process.id}`).then(setTemplates)
  }, [process.id])

  // "Delete-кнопка просто disabled з тултипом (чому)" (AGENTS_TO_DO.md
  // delete-protection Q&A) - proactive UI half of the guards api.ts
  // already enforces server-side.
  const deleteBlockReason = (c) => {
    if (c.is_default) return tr('Cannot delete the default power curve - set a different default first')
    if (curves.length <= 1) return tr('Cannot delete the last remaining power curve')
    const usedBy = programs?.find((p) => p.power_curve_id === c.id)
    if (usedBy) return tr('Used by Program "{{name}}" - assign it a different curve first', { name: usedBy.name })
    return null
  }

  const startNew = () => {
    setCreating(true)
    setDrafts((d) => ({ ...d, new: emptyDraft() }))
    setExpandedIds((ids) => [...ids, 'new'])
  }

  const cancelNew = () => {
    setCreating(false)
    setExpandedIds((ids) => ids.filter((id) => id !== 'new'))
  }

  const toggleRow = (c) => {
    if (!isExpanded(c.id)) {
      setDrafts((d) => ({ ...d, [c.id]: draftFromRow(c) }))
    }
    toggleOne(c.id)
  }

  const updateDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  const changeStep = (id, stepMinutes) => {
    const draft = drafts[id]
    updateDraft(id, { stepMinutes, points: resampleToGrid(draft.points, stepMinutes) })
  }

  const updatePointPower = (id, i, powerWatts) => {
    const draft = drafts[id]
    updateDraft(id, { points: draft.points.map((p, idx) => (idx === i ? { ...p, powerWatts } : p)) })
  }

  const save = async (id) => {
    setBusyId(id)
    setError(null)
    const { zoom, ...body } = drafts[id]
    try {
      if (id === 'new') {
        await request(`/power-curves?processId=${process.id}`, { method: 'POST', body: JSON.stringify(body) })
        cancelNew()
      } else {
        await request(`/power-curves/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
        toggleOne(id)
      }
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      await request(`/power-curves/${id}`, { method: 'DELETE' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const setDefault = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      await request(`/power-curves/${id}/set-default`, { method: 'POST' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  // Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - list row Play always
  // uses the shared default duration and the Default Spectrum Profile
  // ("Для Day Curves використовуємо Default Spectrum Profile") -
  // no per-row selector, that's what the editor's own Test row is for.
  const testCurve = (id, spectrumOverrideId) =>
    startAquariumTest(process.id, {
      kind: 'profile',
      profileType: 'dailyCurve',
      profileId: id,
      spectrumOverrideId,
      durationMs: DEFAULT_TEST_DURATION_SEC * 1000,
    })

  if (!curves || !programs) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
    const totalWh = computeTotalWh(draft.points, draft.stepMinutes, draft.calcMethod)
    // Test/Stop epic - the editor's own draft picks a duration/spectrum
    // (not yet saved anywhere on the row itself, purely local UI state
    // for this test run), defaulting to the shared constant/Default
    // Spectrum Profile the first time this editor is opened.
    const testDurationSec = draft.testDurationSec ?? DEFAULT_TEST_DURATION_SEC
    const testSpectrumId = draft.testSpectrumId ?? defaultTemplate?.id
    const isTestingThis = isSameTestTarget(liveTest, 'profile', { profileType: 'dailyCurve', profileId: id })
    return (
      <div className="py-1 px-2">
        <CRow className="mb-2 gx-2">
          {/* "як в Day Profiles" layout (AGENTS_TO_DO.md 2026-09-21,
              Test/Stop epic) - left column (wider than 50%) holds the
              controls row(s), right column (narrower than 50%) holds
              Description - same split applied to Day Profiles' own
              editor. */}
          <CCol md={8}>
        <div className="d-flex align-items-center gap-2">
          <CFormInput
            size="sm"
            className="flex-grow-1"
            placeholder={tr('Name')}
            value={draft.name}
            onChange={(e) => updateDraft(id, { name: e.target.value })}
          />
          <span className="text-body-secondary small text-nowrap">{tr('Step:')}</span>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            value={draft.stepMinutes}
            onChange={(e) => changeStep(id, Number(e.target.value))}
          >
            {STEP_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </CFormSelect>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            title={tr('Calc method')}
            value={draft.calcMethod}
            onChange={(e) => updateDraft(id, { calcMethod: e.target.value })}
          >
            <option value="raw">{tr('Raw')}</option>
            <option value="smooth">{tr('Smooth')}</option>
          </CFormSelect>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            title={tr('Diagram zoom')}
            value={draft.zoom}
            onChange={(e) => updateDraft(id, { zoom: Number(e.target.value) })}
          >
            {ZOOM_OPTIONS.map((z) => (
              <option key={z} value={z}>
                {z === 1 ? tr('Fit') : `${z}x`}
              </option>
            ))}
          </CFormSelect>
          <span className="text-body-secondary small text-nowrap">{tr('Test:')}</span>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            title={tr('Spectrum Profile to preview against - a Day Curve has no spectrum of its own')}
            value={testSpectrumId ?? ''}
            onChange={(e) => updateDraft(id, { testSpectrumId: Number(e.target.value) })}
          >
            {(templates ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </CFormSelect>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            value={testDurationSec}
            onChange={(e) => updateDraft(id, { testDurationSec: Number(e.target.value) })}
          >
            {TEST_DURATION_OPTIONS_SEC.map((s) => (
              <option key={s} value={s}>
                {s} {tr('sec')}
              </option>
            ))}
          </CFormSelect>
          <AquariumTestStopButton
            active={isTestingThis}
            disabled={id === 'new' || testSpectrumId === undefined}
            onStart={() =>
              startAquariumTest(process.id, {
                kind: 'profile',
                profileType: 'dailyCurve',
                profileId: id,
                spectrumOverrideId: testSpectrumId,
                durationMs: testDurationSec * 1000,
              })
            }
            onStop={() => stopAquariumTest(process.id)}
            label={draft.name || tr('Test')}
          />
        </div>
          </CCol>
          <CCol md={4}>
            <CFormTextarea
              className="h-100"
              size="sm"
              rows={2}
              placeholder={tr('Description')}
              value={draft.description}
              onChange={(e) => updateDraft(id, { description: e.target.value })}
            />
          </CCol>
        </CRow>

        <AquariumProfileChart
          totalUnits={MINUTES_PER_DAY}
          cellUnits={draft.stepMinutes}
          cells={draft.points.map((p) => ({ unit: p.minute, totalW: p.powerWatts }))}
          maxPower={maxPower}
          smooth={draft.calcMethod === 'smooth'}
          formatUnitLabel={(u) => minuteToHHMM(u)}
          majorUnits={[0, 360, 720, 1080, 1440]}
          minorCandidates={[15, 30, 60, 120]}
          nowUnit={isTestingThis ? testVirtualMinute : undefined}
          zoom={draft.zoom}
          mode="editor"
          onCellChange={(unit, watts) => updatePointPower(id, unit / draft.stepMinutes, watts)}
          onDragChange={(info) => setDragInfo(info ? { id, minute: info.unit, powerWatts: info.totalW } : null)}
        />

        <div className="d-flex justify-content-end align-items-center gap-3 mt-2 mb-1">
          {dragInfo?.id === id && (
            <span className="text-body-secondary small">
              {tr('Editing')} {minuteToHHMM(dragInfo.minute)}: <span style={{ fontWeight: 600 }}>{dragInfo.powerWatts.toFixed(1)}W</span>
            </span>
          )}
          <span className="text-body-secondary small">
            {tr('Total:')} <span style={{ fontWeight: 600 }}>{totalWh.toFixed(0)}Wh</span>
          </span>
          <CButton size="sm" color="success" disabled={busyId === id} onClick={() => save(id)}>
            {tr('Save')}
          </CButton>
          <CButton
            size="sm"
            variant="outline"
            color="secondary"
            disabled={busyId === id}
            onClick={() => (id === 'new' ? cancelNew() : toggleOne(id))}
          >
            {tr('Cancel')}
          </CButton>
        </div>
      </div>
    )
  }

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CTable responsive className="table-no-last-border mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell>{tr('Name')}</CTableHeaderCell>
            <CTableHeaderCell>{tr('Preview')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{tr('Smooth')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{tr('Step')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{tr('Max')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{tr('Total')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{tr('Max Total')}</CTableHeaderCell>
            <CTableHeaderCell className="text-end">
              <CButton size="sm" variant="outline" color="secondary" disabled={creating} onClick={startNew}>
                {tr('Create')}
              </CButton>
            </CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {creating && (
            <React.Fragment key="new">
              <CTableRow active>
                <CTableDataCell colSpan={8} className="text-body-secondary small border-bottom-0">
                  {tr('New power curve')}
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={8} className="p-0">
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{renderEditor('new')}</div>
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {curves.map((c) => {
            const noBorderWhenExpanded = isExpanded(c.id) ? 'border-bottom-0' : undefined
            const colSmooth = (
              <CBadge color={c.calc_method === 'smooth' ? 'info' : 'secondary'}>
                {c.calc_method === 'smooth' ? tr('Smooth') : tr('Raw')}
              </CBadge>
            )
            const colStep = <>{c.step_minutes} min</>
            const colMax = <>{Math.max(...c.points.map((p) => p.powerWatts), 0).toFixed(1)}W</>
            const colTotal = <>{computeTotalWh(c.points, c.step_minutes, c.calc_method).toFixed(0)}Wh</>
            const colMaxTotal = c.max_total_wh != null ? `${c.max_total_wh.toFixed(0)}Wh` : '-'
            return (
            <React.Fragment key={c.id}>
              <CTableRow>
                <CTableDataCell title={c.description || undefined} className={noBorderWhenExpanded}>{c.name}</CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>
                  <AquariumPowerCurvePreview curve={c} maxPower={maxPower} />
                </CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colSmooth}</CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colStep}</CTableDataCell>
                <CTableDataCell
                  className={cx(WIDE_ONLY, noBorderWhenExpanded)}
                  title={tr('Peak power (W) this curve declares at any point of the day - its own ceiling, not scaled by Total/Day.')}
                >
                  {colMax}
                </CTableDataCell>
                <CTableDataCell
                  className={cx(WIDE_ONLY, noBorderWhenExpanded)}
                  title={tr('Energy (Wh) this curve would deliver over a full day at its own native power, before any Total/Day scaling.')}
                >
                  {colTotal}
                </CTableDataCell>
                <CTableDataCell
                  className={cx(WIDE_ONLY, noBorderWhenExpanded)}
                  title={tr('The largest Total/Day (Wh) this curve could reach via uniform scaling before a channel\'s own power cap would distort the spectrum.')}
                >
                  {colMaxTotal}
                </CTableDataCell>
                <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                  <div className="d-flex justify-content-end gap-1 ne-row-actions">
                    <DefaultToggle active={c.is_default} disabled={busyId === c.id} onClick={() => setDefault(c.id)} />
                    <ConfirmDeleteButton
                      itemLabel={c.name}
                      disabled={busyId === c.id || Boolean(deleteBlockReason(c))}
                      title={deleteBlockReason(c) ?? undefined}
                      onConfirm={() => remove(c.id)}
                    />
                    <AquariumTestStopButton
                      active={isSameTestTarget(liveTest, 'profile', { profileType: 'dailyCurve', profileId: c.id })}
                      disabled={defaultTemplate === undefined}
                      onStart={() => testCurve(c.id, defaultTemplate?.id)}
                      onStop={() => stopAquariumTest(process.id)}
                      label={c.name}
                    />
                    <ExpandToggleButton expanded={isExpanded(c.id)} onClick={() => toggleRow(c)} />
                  </div>
                </CTableDataCell>
              </CTableRow>
              {isExpanded(c.id) && (
                <CTableRow>
                  <CTableDataCell colSpan={8} className="p-0">
                    <NarrowFields
                      fields={[
                        { label: tr('Smooth'), value: colSmooth },
                        { label: tr('Step'), value: colStep },
                        { label: tr('Max'), value: colMax },
                        { label: tr('Total'), value: colTotal },
                        { label: tr('Max Total'), value: colMaxTotal },
                      ]}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{renderEditor(c.id)}</div>
                  </CTableDataCell>
                </CTableRow>
              )}
            </React.Fragment>
            )
          })}
        </CTableBody>
      </CTable>
    </div>
  )
}

export default AquariumLightControlPowerCurvesTab

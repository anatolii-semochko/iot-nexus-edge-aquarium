import React, { useEffect, useState } from 'react'
import {
  CAlert,
  CBadge,
  CButton,
  CFormInput,
  CFormSelect,
  CFormTextarea,
  CSpinner,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { cilArrowBottom, cilArrowTop, cilTrash } from '@coreui/icons'
import { request } from 'src/api/client'
import IconButton from 'src/components/IconButton'
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import AquariumProfileChart from './AquariumProfileChart'
import AquariumHierarchyPreview from './AquariumHierarchyPreview'

// "Month Profiles" tab (AGENTS_TO_DO.md 2026-09-12, Seasons/profile-
// hierarchy spec, step 4) - second of three new levels above Day
// Profiles. See migrations/015_create_monthly_profiles.sql's own
// header comment for the schema reasoning: a VARIABLE-length periods
// list (same start/next-start-is-end shape as Day Profiles' own
// periods, day-granularity instead of minute-granularity), where each
// period's `startDay` (1-31) is an ABSTRACT repeating-template slot,
// NOT tied to any one real month/year - the same row can back both
// February and July.
//
// The chart was a deliberate 196px stub until 2026-09-14 (the user's
// own words - "якщо це нетривіальна задача, то відкладаємо компоненту
// графіка на наступний крок") - now real, `AquariumProfileChart.jsx`,
// this tab's own first consumer. One cell per day (1-31, not per
// minute) - each day resolves to whichever period covers it, then
// reads THAT period's own template's already-cascaded MPT (step 7,
// `mpt.ts`) instead of descending to raw curve data. `total_wh`/24 and
// `plant_wh`/24 (average Watts over the day) are plotted, not
// `max_watts` (a peak) - averages are the only day-level quantity that
// stays dimensionally meaningful next to each other on one axis and
// meshes with a day-to-day Smooth interpolation the way an
// instantaneous peak wouldn't.
// "common/plant" cell formatting (AGENTS_TO_DO.md 2026-09-19 - "Total"
// already split common/plant on Wh, but a Plant-heavy setup had no way
// to see its own Plant-only Max/Max Total, only its own Total split).
// Item 1 (AGENTS_TO_DO.md 2026-09-20) - each value gets its OWN title,
// not one combined title spanning both. No cursor override anywhere
// here - `title` alone doesn't change it, and the user was explicit
// this must stay the plain pointer/default cursor.
const formatSplit = (common, plant, hasPlantChannels, unit, digits, commonTitle, plantTitle) => {
  if (common == null) return '-'
  const commonSpan = (
    <span key="common" title={commonTitle}>
      {common.toFixed(digits)}
      {unit}
    </span>
  )
  if (!hasPlantChannels || plant == null) return commonSpan
  return (
    <>
      {commonSpan}
      {'/'}
      <span key="plant" title={plantTitle}>
        {plant.toFixed(digits)}
        {unit}
      </span>
    </>
  )
}

const dayCells = (periods, dailyProfiles, weekProfiles) => {
  const sorted = [...periods].sort((a, b) => a.startDay - b.startDay)
  const templateFor = (day) => {
    let covering = sorted[0]
    for (const p of sorted) {
      if (p.startDay <= day) covering = p
      else break
    }
    const list = covering.type === 'dailyProfile' ? dailyProfiles : weekProfiles
    return list?.find((t) => t.id === covering.templateId)
  }
  return Array.from({ length: 31 }, (_, i) => {
    const day = i + 1
    const row = templateFor(day)
    return {
      unit: i,
      totalW: row?.total_wh != null ? row.total_wh / 24 : 0,
      plantW: row?.plant_wh != null ? row.plant_wh / 24 : 0,
    }
  })
}

// Item 3 (AGENTS_TO_DO.md 2026-09-20) - period boundaries in the SAME
// `unit` space `dayCells` above already uses (`startDay - 1`, 0-based),
// skipping the very first period's own boundary (always `startDay: 1`
// -> unit 0) - same "no divider at the very start" convention the big
// `AquariumProfileChart`'s own `periods` prop already follows.
const periodStartUnits = (periods) =>
  [...periods]
    .sort((a, b) => a.startDay - b.startDay)
    .slice(1)
    .map((p) => p.startDay - 1)

const emptyDraft = () => ({
  name: '',
  description: '',
  calcMethod: 'raw',
  periods: [{ startDay: 1, type: 'dailyProfile', templateId: null }],
})

const draftFromRow = (m) => ({
  name: m.name,
  description: m.description ?? '',
  calcMethod: m.calc_method,
  periods: m.periods,
})

// Boundary between period i-1 and period i is period i's own
// `startDay` - moving it only ever touches period i (unlike Day
// Profiles' own `moveBoundary`, which also updates the PREVIOUS
// period's `end` - there's no explicit `end` field here, the next
// period's own `startDay` already implies it).
const moveBoundary = (periods, i, value) => {
  const lowerLimit = periods[i - 1].startDay + 1
  const upperLimit = i < periods.length - 1 ? periods[i + 1].startDay - 1 : 31
  const clamped = Math.min(Math.max(value, lowerLimit), upperLimit)
  return periods.map((p, idx) => (idx === i ? { ...p, startDay: clamped } : p))
}

const AquariumLightControlMonthProfilesTab = ({ process }) => {
  const mainChannels = process?.config?.mainChannels ?? []
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)
  const [monthProfiles, setMonthProfiles] = useState(null)
  const [dailyProfiles, setDailyProfiles] = useState(null)
  const [weekProfiles, setWeekProfiles] = useState(null)
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const [hoveredPeriod, setHoveredPeriod] = useState(null)
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)

  const reload = () =>
    request('/monthly-profiles')
      .then(setMonthProfiles)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request('/light-programs').then(setDailyProfiles)
    request('/weekly-profiles').then(setWeekProfiles)
  }, [])

  const templateName = (type, id) => {
    if (id === null) return null
    const list = type === 'dailyProfile' ? dailyProfiles : weekProfiles
    return list?.find((t) => t.id === id)?.name ?? null
  }

  // Item 1 (AGENTS_TO_DO.md 2026-09-20) - same lookup each period row's
  // own `referencedConflict` ring already runs, reused for the footer's
  // one-line summary.
  const templateHasConflict = (type, id) => {
    if (id === null) return false
    const list = type === 'dailyProfile' ? dailyProfiles : weekProfiles
    return Boolean(list?.find((t) => t.id === id)?.has_conflict)
  }

  const deleteBlockReason = (m) => {
    if (monthProfiles.length <= 1) return 'Cannot delete the last remaining month profile'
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

  const toggleRow = (m) => {
    if (!isExpanded(m.id)) {
      setDrafts((d) => ({ ...d, [m.id]: draftFromRow(m) }))
    }
    toggleOne(m.id)
  }

  const updateDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  const setPeriodStart = (id, i, value) => {
    const draft = drafts[id]
    updateDraft(id, { periods: moveBoundary(draft.periods, i, value) })
  }

  const setPeriodType = (id, i, type) => {
    const draft = drafts[id]
    const periods = draft.periods.map((p, idx) => (idx === i ? { ...p, type, templateId: null } : p))
    updateDraft(id, { periods })
  }

  const setPeriodTemplate = (id, i, templateId) => {
    const draft = drafts[id]
    const periods = draft.periods.map((p, idx) => (idx === i ? { ...p, templateId } : p))
    updateDraft(id, { periods })
  }

  // Swaps `{type, templateId}` between two ADJACENT periods - same
  // "swap the assignment, not the boundary/identity" convention Week
  // Profiles' own `swapDays` and Day Profiles' own `swapOrder` already
  // use.
  const swapOrder = (id, i, direction) => {
    const draft = drafts[id]
    const j = i + direction
    if (j < 0 || j >= draft.periods.length) return
    const periods = [...draft.periods]
    const a = { type: periods[i].type, templateId: periods[i].templateId }
    periods[i] = { ...periods[i], ...{ type: periods[j].type, templateId: periods[j].templateId } }
    periods[j] = { ...periods[j], ...a }
    updateDraft(id, { periods })
  }

  // A pure splice - no neighbor adjustment needed for i > 0 (the next
  // period's own `startDay` already implies where the removed one
  // ended). Removing period 0 promotes the new first period back to
  // `startDay: 1` (fixed, per `isValidMonthlyPeriods`'s own check).
  const removePeriod = (id, i) => {
    const draft = drafts[id]
    if (draft.periods.length <= 1) return
    const periods = [...draft.periods]
    periods.splice(i, 1)
    if (i === 0 && periods.length > 0) periods[0] = { ...periods[0], startDay: 1 }
    updateDraft(id, { periods })
  }

  const canAddPeriod = (draft) => draft.periods[draft.periods.length - 1].startDay < 31

  // Fix (AGENTS_TO_DO.md 2026-09-20, "Періоди на графіку мають однакову
  // ширину") - a period's own end is always implicitly the NEXT
  // period's own start (documented, intentional - AGENTS.md), so a
  // period's real on-chart width is entirely decided by how far apart
  // ITS OWN startDay and the next period's startDay are. This always
  // defaulted to a flat `+1`, so the moment a period's own `type` got
  // switched to Week (or, on Year Profiles, Month) but "Add Period" was
  // clicked without also hand-editing the new startDay number, the
  // PREVIOUS period silently collapsed back to a 1-day span regardless
  // of the type just chosen for it - the type dropdown never had any
  // real visual effect by default. Now the default jump reflects the
  // PREVIOUS period's own type's natural span, so picking Week and
  // clicking Add Period actually produces a 7-day-wide period out of
  // the box (still just a default - direct day-number edits after the
  // fact still override it same as before).
  const PERIOD_TYPE_SPAN_DAYS = { dailyProfile: 1, weeklyProfile: 7 }
  const addPeriod = (id) => {
    const draft = drafts[id]
    const last = draft.periods[draft.periods.length - 1]
    if (last.startDay >= 31) return
    const nextStartDay = Math.min(last.startDay + (PERIOD_TYPE_SPAN_DAYS[last.type] ?? 1), 31)
    updateDraft(id, { periods: [...draft.periods, { startDay: nextStartDay, type: 'dailyProfile', templateId: null }] })
  }

  const save = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      const draft = drafts[id]
      const body = JSON.stringify({
        name: draft.name,
        description: draft.description,
        periods: draft.periods,
        calcMethod: draft.calcMethod,
      })
      if (id === 'new') {
        await request('/monthly-profiles', { method: 'POST', body })
        cancelNew()
      } else {
        await request(`/monthly-profiles/${id}`, { method: 'PATCH', body })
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
      await request(`/monthly-profiles/${id}`, { method: 'DELETE' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  if (!monthProfiles || !dailyProfiles || !weekProfiles) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
    // Item 1 (AGENTS_TO_DO.md 2026-09-20) - the footer's own one-line
    // conflict summary - which periods reference an already-conflicted
    // template (inherited, same lookup each period row's own ring uses).
    const conflictingPeriodLabels = draft.periods
      .filter((p) => templateHasConflict(p.type, p.templateId))
      .map((p) => `day ${p.startDay}`)
      .join(', ')
    return (
      <div className="py-1 px-2">
        <div className="mb-2 d-flex gap-2">
          <CFormInput
            size="sm"
            className="flex-grow-1"
            placeholder="Name"
            value={draft.name}
            onChange={(e) => updateDraft(id, { name: e.target.value })}
          />
          <span className="text-body-secondary small text-nowrap align-self-center">Calc:</span>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            value={draft.calcMethod}
            onChange={(e) => updateDraft(id, { calcMethod: e.target.value })}
          >
            <option value="raw">Raw</option>
            <option value="smooth">Smooth</option>
          </CFormSelect>
        </div>
        <CFormTextarea
          className="mb-2"
          size="sm"
          rows={2}
          placeholder="Description"
          value={draft.description}
          onChange={(e) => updateDraft(id, { description: e.target.value })}
        />

        <AquariumProfileChart
          totalUnits={31}
          cellUnits={1}
          cells={dayCells(draft.periods, dailyProfiles, weekProfiles)}
          maxPower={maxPower}
          showPlantLine={hasPlantChannels}
          smooth={draft.calcMethod === 'smooth'}
          periods={draft.periods.map((p, i) => ({
            start: p.startDay - 1,
            end: (draft.periods[i + 1]?.startDay ?? 32) - 1,
          }))}
          hoveredIndex={hoveredPeriod?.id === id ? hoveredPeriod.index : null}
          formatUnitLabel={(u) => `${u + 1}`}
          majorUnits={[0, 10, 20, 30]}
          minorCandidates={[1, 2, 5]}
        />

        {(() => {
          // Item 4 (AGENTS_TO_DO.md 2026-09-20) - same two-column split
          // Day Profiles' own periods table already uses: `periods` plus
          // one trailing "Add Period" slot are split column-major, column
          // 1 gets the first `ceil((N+1)/2)` items (always real periods),
          // column 2 gets the rest with Add Period landing as its own
          // last item - no header row, same as Day Profiles' own two
          // mini-tables (self-evident from the day-number/type/template
          // inputs themselves).
          const renderMonthPeriodRow = (p, i) => {
            // Item 6 (AGENTS_TO_DO.md 2026-09-20) - not the blanket `hover`
            // CoreUI prop on the `<CTable>` below, which would also
            // highlight the Add Period row since it's a real `<CTableRow>`
            // in the same body - only real period rows ever light up.
            // ДОДАТКОВО (2026-09-20) - same `--cui-warning` amber the
            // diagram's own hoveredIndex rect uses (0.3 fillOpacity over
            // the diagram's BLACK background) rather than CoreUI's own
            // gray `active` - a low alpha (0.18) keeps it legible as a
            // pale wash on this table's WHITE background. Fix (2026-09-20,
            // "ти жовту підсвітку взагалі видалив") - a background set on
            // the `<CTableRow>` ITSELF turned out completely invisible in
            // practice - each `<CTableDataCell>` paints its OWN opaque
            // white background over the row's, a plain HTML table quirk
            // (confirmed via computed style: the `<tr>` genuinely had the
            // amber color, every `<td>` was solid white on top of it) -
            // so the color has to go on each CELL instead.
            const hoverBg = hoveredPeriod?.id === id && hoveredPeriod?.index === i ? 'rgba(255, 193, 7, 0.18)' : undefined
            return (
              <CTableRow
                key={i}
                onMouseEnter={() => setHoveredPeriod({ id, index: i })}
                onMouseLeave={() => setHoveredPeriod((h) => (h?.id === id ? null : h))}
              >
              <CTableDataCell style={{ whiteSpace: 'nowrap', width: 0, backgroundColor: hoverBg }}>
                {i === 0 ? (
                  <span className="text-body-secondary d-block text-center border rounded-1" style={{ padding: 2 }}>
                    1
                  </span>
                ) : (
                  <CFormInput
                    size="sm"
                    type="number"
                    min={1}
                    max={31}
                    style={{ width: '4.5rem' }}
                    value={p.startDay}
                    onChange={(e) => setPeriodStart(id, i, Number(e.target.value))}
                  />
                )}
              </CTableDataCell>
              <CTableDataCell style={{ width: 0, backgroundColor: hoverBg }}>
                <CFormSelect
                  size="sm"
                  style={{ width: 'auto' }}
                  value={p.type}
                  onChange={(e) => setPeriodType(id, i, e.target.value)}
                >
                  <option value="dailyProfile">Day</option>
                  <option value="weeklyProfile">Week</option>
                </CFormSelect>
              </CTableDataCell>
              <CTableDataCell style={{ backgroundColor: hoverBg }}>
                {(() => {
                  // Item 2 (AGENTS_TO_DO.md 2026-09-20, cascaded conflict
                  // propagation) - inherits the referenced child's own
                  // `has_conflict`, static background (not a live blink -
                  // no curve/spectrum combination is being chosen HERE).
                  const options = p.type === 'dailyProfile' ? dailyProfiles : weekProfiles
                  const referencedConflict = p.templateId != null && options.find((t) => t.id === p.templateId)?.has_conflict
                  return (
                    <div
                      style={referencedConflict ? { boxShadow: '0 0 0 2px var(--cui-danger, #e55353)', borderRadius: '0.25rem' } : undefined}
                      title={referencedConflict ? 'This period references a template that already has a conflicting period.' : undefined}
                    >
                      <CFormSelect
                        size="sm"
                        value={p.templateId ?? ''}
                        onChange={(e) => setPeriodTemplate(id, i, e.target.value ? Number(e.target.value) : null)}
                      >
                        <option value="">- none -</option>
                        {options.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </CFormSelect>
                    </div>
                  )
                })()}
              </CTableDataCell>
              <CTableDataCell className="text-end" style={{ width: 0, backgroundColor: hoverBg }}>
                <div className="d-flex justify-content-end">
                  <IconButton
                    icon={cilArrowTop}
                    size="sm"
                    variant="ghost"
                    disabled={i === 0}
                    onClick={() => swapOrder(id, i, -1)}
                    ariaLabel="Move up"
                  />
                  <IconButton
                    icon={cilArrowBottom}
                    size="sm"
                    variant="ghost"
                    disabled={i === draft.periods.length - 1}
                    onClick={() => swapOrder(id, i, 1)}
                    ariaLabel="Move down"
                  />
                  <IconButton
                    icon={cilTrash}
                    size="sm"
                    variant="ghost"
                    color="danger"
                    disabled={draft.periods.length <= 1}
                    onClick={() => removePeriod(id, i)}
                    ariaLabel="Remove period"
                  />
                </div>
              </CTableDataCell>
              </CTableRow>
            )
          }
          const colSize = Math.ceil((draft.periods.length + 1) / 2)
          const col1Periods = draft.periods.slice(0, colSize)
          const col2Periods = draft.periods.slice(colSize)
          return (
            <div className="d-flex gap-2 mb-2">
              <CTable small borderless className="mb-0" style={{ flex: 1 }}>
                <CTableBody>{col1Periods.map((p, j) => renderMonthPeriodRow(p, j))}</CTableBody>
              </CTable>
              <CTable small borderless className="mb-0" style={{ flex: 1 }}>
                <CTableBody>
                  {col2Periods.map((p, j) => renderMonthPeriodRow(p, colSize + j))}
                  <CTableRow>
                    <CTableDataCell colSpan={4} className="p-1">
                      <CButton
                        size="sm"
                        variant="outline"
                        color="secondary"
                        className="w-100"
                        disabled={!canAddPeriod(draft)}
                        onClick={() => addPeriod(id)}
                      >
                        Add Period
                      </CButton>
                    </CTableDataCell>
                  </CTableRow>
                </CTableBody>
              </CTable>
            </div>
          )
        })()}

        <div className="d-flex align-items-center gap-2 my-1">
          {conflictingPeriodLabels && (
            // Fix (AGENTS_TO_DO.md 2026-09-20, "не повідомляє, що за
            // конфлікт") - "Conflicting periods: day 1" alone never said
            // WHAT was wrong. This level only ever INHERITS a conflict
            // from whichever Day/Week Profile a period points at (that
            // child's own periods are the ones whose assigned templates
            // can't deliver the requested power) - spelled out below.
            <div
              className="text-danger small text-truncate"
              style={{ flex: '1 1 auto', minWidth: 0 }}
              title={`These periods reference a template whose own assigned templates can't deliver the requested power: ${conflictingPeriodLabels}`}
            >
              Referenced templates can't deliver requested power at: {conflictingPeriodLabels}
            </div>
          )}
          <div className="d-flex align-items-center gap-2 ms-auto flex-shrink-0">
            <CButton size="sm" color="success" disabled={busyId === id} onClick={() => save(id)}>
              Save
            </CButton>
            <CButton
              size="sm"
              variant="outline"
              color="secondary"
              disabled={busyId === id}
              onClick={() => (id === 'new' ? cancelNew() : toggleOne(id))}
            >
              Cancel
            </CButton>
          </div>
        </div>
      </div>
    )
  }

  const columnCount = 8

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CTable responsive className="table-no-last-border mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell>Name</CTableHeaderCell>
            <CTableHeaderCell>Description</CTableHeaderCell>
            <CTableHeaderCell>Preview</CTableHeaderCell>
            <CTableHeaderCell>Smooth</CTableHeaderCell>
            <CTableHeaderCell>Max</CTableHeaderCell>
            <CTableHeaderCell>Total</CTableHeaderCell>
            <CTableHeaderCell>Max Total</CTableHeaderCell>
            <CTableHeaderCell className="text-end">
              <CButton size="sm" variant="outline" color="secondary" disabled={creating} onClick={startNew}>
                Create
              </CButton>
            </CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {creating && (
            <React.Fragment key="new">
              <CTableRow active>
                <CTableDataCell colSpan={columnCount} className="text-body-secondary small border-bottom-0">
                  New month profile
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={columnCount} className="p-0">
                  {renderEditor('new')}
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {monthProfiles.map((m) => {
            const noBorderWhenExpanded = isExpanded(m.id) ? 'border-bottom-0' : undefined
            const summary = m.periods
              .map((p) => `${p.startDay}: ${templateName(p.type, p.templateId) ?? 'unassigned'}`)
              .join(', ')
            return (
              <React.Fragment key={m.id}>
                <CTableRow color={m.has_conflict ? 'warning' : undefined}>
                  <CTableDataCell className={noBorderWhenExpanded}>{m.name}</CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <div
                      style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={m.description || ''}
                    >
                      {m.description}
                    </div>
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded} title={summary}>
                    <AquariumHierarchyPreview
                      cells={dayCells(m.periods, dailyProfiles, weekProfiles)}
                      totalUnits={31}
                      maxPower={maxPower}
                      showPlantLine={hasPlantChannels}
                      periodStarts={periodStartUnits(m.periods)}
                    />
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <CBadge color={m.calc_method === 'smooth' ? 'info' : 'secondary'}>
                      {m.calc_method === 'smooth' ? 'Smooth' : 'Raw'}
                    </CBadge>
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(
                      m.max_watts,
                      m.plant_max_watts,
                      hasPlantChannels,
                      'W',
                      1,
                      'Peak power (W) any single day in this month could draw, across ALL channels - the highest across all its days.',
                      'Peak power (W) any single day in this month could draw, from PLANT channels only - the highest across all its days.',
                    )}
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(
                      m.total_wh,
                      m.plant_wh,
                      hasPlantChannels,
                      'Wh',
                      0,
                      'Energy (Wh) the tightest day in this month would deliver at its own native power, across ALL channels - a minimum across its days, not an average, since Total/Day is one persistent dial.',
                      'Energy (Wh) the tightest day in this month would deliver at its own native power, from PLANT channels only - a minimum across its days, not an average.',
                    )}
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(
                      m.max_total_wh,
                      m.plant_max_total_wh,
                      hasPlantChannels,
                      'Wh',
                      0,
                      'The largest Total/Day (Wh) safe for EVERY day in this month, across ALL channels - the tightest (minimum) ceiling across all of them.',
                      'The largest Total/Day (Wh) safe for EVERY day in this month, from PLANT channels only - the tightest (minimum) ceiling across all of them.',
                    )}
                  </CTableDataCell>
                  <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                    <div className="d-flex justify-content-end gap-1">
                      <ConfirmDeleteButton
                        itemLabel={m.name}
                        disabled={busyId === m.id || Boolean(deleteBlockReason(m))}
                        title={deleteBlockReason(m) ?? undefined}
                        onConfirm={() => remove(m.id)}
                      />
                      <ExpandToggleButton expanded={isExpanded(m.id)} onClick={() => toggleRow(m)} />
                    </div>
                  </CTableDataCell>
                </CTableRow>
                {isExpanded(m.id) && (
                  <CTableRow>
                    <CTableDataCell colSpan={columnCount} className="p-0">
                      {renderEditor(m.id)}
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

export default AquariumLightControlMonthProfilesTab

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

// "Year Profiles" tab (AGENTS_TO_DO.md 2026-09-12, Seasons/profile-
// hierarchy spec, step 5) - top of the profile hierarchy, and the only
// level with REAL calendar anchoring (see
// migrations/016_create_yearly_profiles.sql's own header comment) -
// `startMonth`/`startDay` are genuine mm/dd values, not an abstract
// repeating slot like monthlyProfile's own `startDay`. Same variable-
// length periods shape as Month Profiles, `type` extended with a third
// option (`monthlyProfile`) since quarterlyProfile was dropped from the
// hierarchy (2026-09-12 decision - a multi-month "season" is already
// expressible as consecutive periods here directly).
//
// Chart real since 2026-09-14 (`AquariumProfileChart.jsx`, same "one
// cell per day, average Watts not peak" reasoning as Month Profiles'
// own - see that file's header comment for the full "why average, not
// max_watts" explanation).

// Jan->Dec day counts, Feb given as 29 - same permissive-for-leap-days
// reasoning as the API's own `MONTH_DAYS` (api.ts) - real membership on
// any given real year is ordinary date-range comparison at DMCTW-
// compute time, not this table's concern; this table only bounds valid
// mm/dd and orders periods against each other.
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

const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const dayOfYear = (month, day) => {
  let total = 0
  for (let m = 1; m < month; m++) total += MONTH_DAYS[m - 1]
  return total + day
}
const fromDayOfYear = (doy) => {
  let remaining = doy
  for (let m = 1; m <= 12; m++) {
    if (remaining <= MONTH_DAYS[m - 1]) return { startMonth: m, startDay: remaining }
    remaining -= MONTH_DAYS[m - 1]
  }
  return { startMonth: 12, startDay: 31 }
}

// Item 2 (AGENTS_TO_DO.md 2026-09-20, retried) - all 12 REAL month
// starts, not a flat interval. First attempt fed this straight into
// `majorUnits` (labels+gridlines together) - that fixed the alignment
// for THOSE 12 lines, but `minorCandidates=[1,5,10]` was still there
// drawing its OWN flat-10-day-interval gridlines (plus a text label on
// every one of THOSE, and every one of the 12 month lines too) -
// neither the flat-10-day lines nor their labels have anything to do
// with real months, so the result was both still-misaligned gray lines
// (the 10-day ones) AND an unreadable wall of overlapping date labels.
// Now: `majorUnits` stays the ORIGINAL sparse quarterly set (readable
// labels, unchanged from before Round 9), `unlabeledUnits` carries all
// 12 real month starts as plain tick marks (no label, no interval
// arithmetic to drift), and `minorCandidates` is gone entirely - there
// is no flat interval that means anything on a real calendar, so this
// axis has none.
const MONTH_START_UNITS = Array.from({ length: 12 }, (_, m) => dayOfYear(m + 1, 1) - 1)

// One cell per day-of-year (0-365, `dayOfYear` is 1-based so this
// subtracts 1) - same resolve-then-read-already-cascaded-MPT approach
// as Month Profiles' own `dayCells`, one level deeper (`type` can also
// be `monthlyProfile` here, resolved against `monthProfiles`).
const dayCells = (periods, dailyProfiles, weekProfiles, monthProfiles) => {
  const sorted = [...periods].sort((a, b) => dayOfYear(a.startMonth, a.startDay) - dayOfYear(b.startMonth, b.startDay))
  const listFor = (type) => ({ dailyProfile: dailyProfiles, weeklyProfile: weekProfiles, monthlyProfile: monthProfiles })[type]
  const templateFor = (doy) => {
    let covering = sorted[0]
    for (const p of sorted) {
      if (dayOfYear(p.startMonth, p.startDay) <= doy) covering = p
      else break
    }
    return listFor(covering.type)?.find((t) => t.id === covering.templateId)
  }
  return Array.from({ length: 366 }, (_, i) => {
    const doy = i + 1
    const row = templateFor(doy)
    return {
      unit: i,
      totalW: row?.total_wh != null ? row.total_wh / 24 : 0,
      plantW: row?.plant_wh != null ? row.plant_wh / 24 : 0,
    }
  })
}

// Item 3 (AGENTS_TO_DO.md 2026-09-20) - period boundaries in the SAME
// `unit` space `dayCells` above already uses (`dayOfYear - 1`,
// 0-based), skipping the first period's own boundary - same "no
// divider at the very start" convention `AquariumProfileChart`'s own
// `periods` prop already follows.
const periodStartUnits = (periods) =>
  [...periods]
    .sort((a, b) => dayOfYear(a.startMonth, a.startDay) - dayOfYear(b.startMonth, b.startDay))
    .slice(1)
    .map((p) => dayOfYear(p.startMonth, p.startDay) - 1)

const emptyDraft = () => ({
  name: '',
  description: '',
  calcMethod: 'raw',
  periods: [{ startMonth: 1, startDay: 1, type: 'dailyProfile', templateId: null }],
})

const draftFromRow = (y) => ({
  name: y.name,
  description: y.description ?? '',
  calcMethod: y.calc_method,
  periods: y.periods,
})

// Same "boundary edit only ever touches period i itself" reasoning as
// Month Profiles' own `moveBoundary` - no explicit `end` field, the
// next period's own mm/dd (or Dec 31 for the last one) already implies
// it. Proposed month/day is first clamped to a real day-count for that
// month, then the resulting day-of-year is clamped against neighbors,
// then converted back to mm/dd.
const moveBoundary = (periods, i, proposedMonth, proposedDay) => {
  const clampedDay = Math.min(Math.max(proposedDay, 1), MONTH_DAYS[proposedMonth - 1])
  const proposedDoy = dayOfYear(proposedMonth, clampedDay)
  const lowerLimit = dayOfYear(periods[i - 1].startMonth, periods[i - 1].startDay) + 1
  const upperLimit = i < periods.length - 1 ? dayOfYear(periods[i + 1].startMonth, periods[i + 1].startDay) - 1 : 366
  const clampedDoy = Math.min(Math.max(proposedDoy, lowerLimit), upperLimit)
  const { startMonth, startDay } = fromDayOfYear(clampedDoy)
  return periods.map((p, idx) => (idx === i ? { ...p, startMonth, startDay } : p))
}

const AquariumLightControlYearProfilesTab = ({ process }) => {
  const mainChannels = process?.config?.mainChannels ?? []
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)
  const [hoveredPeriod, setHoveredPeriod] = useState(null)
  const [yearProfiles, setYearProfiles] = useState(null)
  const [dailyProfiles, setDailyProfiles] = useState(null)
  const [weekProfiles, setWeekProfiles] = useState(null)
  const [monthProfiles, setMonthProfiles] = useState(null)
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)

  const reload = () =>
    request('/yearly-profiles')
      .then(setYearProfiles)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request('/light-programs').then(setDailyProfiles)
    request('/weekly-profiles').then(setWeekProfiles)
    request('/monthly-profiles').then(setMonthProfiles)
  }, [])

  const listForType = (type) =>
    type === 'dailyProfile' ? dailyProfiles : type === 'weeklyProfile' ? weekProfiles : monthProfiles

  const templateName = (type, id) => {
    if (id === null) return null
    return listForType(type)?.find((t) => t.id === id)?.name ?? null
  }

  // Item 1 (AGENTS_TO_DO.md 2026-09-20) - same lookup each period row's
  // own `referencedConflict` ring already runs, reused for the footer's
  // one-line summary.
  const templateHasConflict = (type, id) => {
    if (id === null) return false
    return Boolean(listForType(type)?.find((t) => t.id === id)?.has_conflict)
  }

  const mmdd = (month, day) => `${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`

  const deleteBlockReason = (y) => {
    if (yearProfiles.length <= 1) return 'Cannot delete the last remaining year profile'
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

  const toggleRow = (y) => {
    if (!isExpanded(y.id)) {
      setDrafts((d) => ({ ...d, [y.id]: draftFromRow(y) }))
    }
    toggleOne(y.id)
  }

  const updateDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  const setPeriodMonth = (id, i, month) => {
    const draft = drafts[id]
    updateDraft(id, { periods: moveBoundary(draft.periods, i, month, draft.periods[i].startDay) })
  }

  const setPeriodDay = (id, i, day) => {
    const draft = drafts[id]
    updateDraft(id, { periods: moveBoundary(draft.periods, i, draft.periods[i].startMonth, day) })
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
  // convention every other profile level's own periods table uses.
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

  const removePeriod = (id, i) => {
    const draft = drafts[id]
    if (draft.periods.length <= 1) return
    const periods = [...draft.periods]
    periods.splice(i, 1)
    if (i === 0 && periods.length > 0) periods[0] = { ...periods[0], startMonth: 1, startDay: 1 }
    updateDraft(id, { periods })
  }

  const canAddPeriod = (draft) => {
    const last = draft.periods[draft.periods.length - 1]
    return dayOfYear(last.startMonth, last.startDay) < 366
  }

  // Fix (AGENTS_TO_DO.md 2026-09-20, "Періоди на графіку мають однакову
  // ширину") - see Month Profiles' own identical fix for the full
  // reasoning: a period's on-chart width is entirely decided by how far
  // apart ITS OWN start and the NEXT period's start are (documented,
  // intentional - AGENTS.md), so a flat `+1` default here meant picking
  // Week/Month for a period's own `type` never had any visual effect
  // unless the day number was ALSO hand-edited after adding the next
  // period. `monthlyProfile` jumps to the 1st of the NEXT real calendar
  // month (not a nominal +30) - this axis already has real month
  // lengths available via `dayOfYear`, no reason to approximate.
  const nextPeriodStart = (last) => {
    if (last.type === 'weeklyProfile') return fromDayOfYear(dayOfYear(last.startMonth, last.startDay) + 7)
    if (last.type === 'monthlyProfile') return { startMonth: last.startMonth === 12 ? 1 : last.startMonth + 1, startDay: 1 }
    return fromDayOfYear(dayOfYear(last.startMonth, last.startDay) + 1)
  }
  const addPeriod = (id) => {
    const draft = drafts[id]
    const last = draft.periods[draft.periods.length - 1]
    const lastDoy = dayOfYear(last.startMonth, last.startDay)
    if (lastDoy >= 366) return
    const proposed = nextPeriodStart(last)
    const { startMonth, startDay } = dayOfYear(proposed.startMonth, proposed.startDay) > 366 ? fromDayOfYear(366) : proposed
    updateDraft(id, { periods: [...draft.periods, { startMonth, startDay, type: 'dailyProfile', templateId: null }] })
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
        await request('/yearly-profiles', { method: 'POST', body })
        cancelNew()
      } else {
        await request(`/yearly-profiles/${id}`, { method: 'PATCH', body })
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
      await request(`/yearly-profiles/${id}`, { method: 'DELETE' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  if (!yearProfiles || !dailyProfiles || !weekProfiles || !monthProfiles) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
    // Item 1 (AGENTS_TO_DO.md 2026-09-20) - the footer's own one-line
    // conflict summary - which periods reference an already-conflicted
    // template (inherited, same lookup each period row's own ring uses).
    const conflictingPeriodLabels = draft.periods
      .filter((p) => templateHasConflict(p.type, p.templateId))
      .map((p) => mmdd(p.startMonth, p.startDay))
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
          totalUnits={366}
          cellUnits={1}
          cells={dayCells(draft.periods, dailyProfiles, weekProfiles, monthProfiles)}
          maxPower={maxPower}
          showPlantLine={hasPlantChannels}
          smooth={draft.calcMethod === 'smooth'}
          periods={draft.periods.map((p, i) => ({
            start: dayOfYear(p.startMonth, p.startDay) - 1,
            end:
              (draft.periods[i + 1]
                ? dayOfYear(draft.periods[i + 1].startMonth, draft.periods[i + 1].startDay)
                : 367) - 1,
          }))}
          hoveredIndex={hoveredPeriod?.id === id ? hoveredPeriod.index : null}
          formatUnitLabel={(u) => {
            const { startMonth, startDay } = fromDayOfYear(u + 1)
            return mmdd(startMonth, startDay)
          }}
          majorUnits={[0, dayOfYear(4, 1) - 1, dayOfYear(7, 1) - 1, dayOfYear(10, 1) - 1]}
          unlabeledUnits={MONTH_START_UNITS}
        />

        {(() => {
          // Item 4 (AGENTS_TO_DO.md 2026-09-20) - same two-column split
          // Day Profiles' own periods table already uses: `periods` plus
          // one trailing "Add Period" slot are split column-major, column
          // 1 gets the first `ceil((N+1)/2)` items (always real periods),
          // column 2 gets the rest with Add Period landing as its own
          // last item - no header row, same as Day Profiles' own two
          // mini-tables.
          const renderYearPeriodRow = (p, i) => {
            // Item 6 (AGENTS_TO_DO.md 2026-09-20) - see Month Profiles'
            // own identical fix: not the blanket `hover` prop on
            // `<CTable>`, so the Add Period row (which never sets
            // `hoveredPeriod`) never lights up. ДОДАТКОВО (2026-09-20) -
            // same `--cui-warning` amber the diagram's own hoveredIndex
            // rect uses, not CoreUI's gray `active`. Fix (2026-09-20,
            // "ти жовту підсвітку взагалі видалив") - see Month Profiles'
            // own identical fix: a background on the `<CTableRow>` ITSELF
            // is invisible in practice, every `<CTableDataCell>` paints
            // its own opaque white background on top of it - the color
            // has to go on each CELL instead.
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
                    {mmdd(1, 1)}
                  </span>
                ) : (
                  <div className="d-flex gap-1">
                    <CFormInput
                      size="sm"
                      type="number"
                      min={1}
                      max={12}
                      style={{ width: '3.5rem' }}
                      value={p.startMonth}
                      onChange={(e) => setPeriodMonth(id, i, Number(e.target.value))}
                    />
                    <CFormInput
                      size="sm"
                      type="number"
                      min={1}
                      max={MONTH_DAYS[p.startMonth - 1]}
                      style={{ width: '3.5rem' }}
                      value={p.startDay}
                      onChange={(e) => setPeriodDay(id, i, Number(e.target.value))}
                    />
                  </div>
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
                  <option value="monthlyProfile">Month</option>
                </CFormSelect>
              </CTableDataCell>
              <CTableDataCell style={{ backgroundColor: hoverBg }}>
                {(() => {
                  // Item 2 (AGENTS_TO_DO.md 2026-09-20, cascaded conflict
                  // propagation) - inherits the referenced child's own
                  // `has_conflict`, static background (not a live blink -
                  // no curve/spectrum combination is being chosen HERE).
                  const options = listForType(p.type)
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
                <CTableBody>{col1Periods.map((p, j) => renderYearPeriodRow(p, j))}</CTableBody>
              </CTable>
              <CTable small borderless className="mb-0" style={{ flex: 1 }}>
                <CTableBody>
                  {col2Periods.map((p, j) => renderYearPeriodRow(p, colSize + j))}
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
            // конфлікт") - see Month Profiles' own identical fix: this
            // level only ever INHERITS a conflict from whichever Day/
            // Week/Month Profile a period points at.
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
                  New year profile
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={columnCount} className="p-0">
                  {renderEditor('new')}
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {yearProfiles.map((y) => {
            const noBorderWhenExpanded = isExpanded(y.id) ? 'border-bottom-0' : undefined
            const summary = y.periods
              .map((p) => `${mmdd(p.startMonth, p.startDay)}: ${templateName(p.type, p.templateId) ?? 'unassigned'}`)
              .join(', ')
            return (
              <React.Fragment key={y.id}>
                <CTableRow color={y.has_conflict ? 'warning' : undefined}>
                  <CTableDataCell className={noBorderWhenExpanded}>{y.name}</CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <div
                      style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={y.description || ''}
                    >
                      {y.description}
                    </div>
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded} title={summary}>
                    <AquariumHierarchyPreview
                      cells={dayCells(y.periods, dailyProfiles, weekProfiles, monthProfiles)}
                      totalUnits={366}
                      maxPower={maxPower}
                      showPlantLine={hasPlantChannels}
                      periodStarts={periodStartUnits(y.periods)}
                    />
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <CBadge color={y.calc_method === 'smooth' ? 'info' : 'secondary'}>
                      {y.calc_method === 'smooth' ? 'Smooth' : 'Raw'}
                    </CBadge>
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(
                      y.max_watts,
                      y.plant_max_watts,
                      hasPlantChannels,
                      'W',
                      1,
                      'Peak power (W) any single day in this year could draw, across ALL channels - the highest across all its days.',
                      'Peak power (W) any single day in this year could draw, from PLANT channels only - the highest across all its days.',
                    )}
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(
                      y.total_wh,
                      y.plant_wh,
                      hasPlantChannels,
                      'Wh',
                      0,
                      'Energy (Wh) the tightest day in this year would deliver at its own native power, across ALL channels - a minimum across its days, not an average, since Total/Day is one persistent dial.',
                      'Energy (Wh) the tightest day in this year would deliver at its own native power, from PLANT channels only - a minimum across its days, not an average.',
                    )}
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(
                      y.max_total_wh,
                      y.plant_max_total_wh,
                      hasPlantChannels,
                      'Wh',
                      0,
                      'The largest Total/Day (Wh) safe for EVERY day in this year, across ALL channels - the tightest (minimum) ceiling across all of them.',
                      'The largest Total/Day (Wh) safe for EVERY day in this year, from PLANT channels only - the tightest (minimum) ceiling across all of them.',
                    )}
                  </CTableDataCell>
                  <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                    <div className="d-flex justify-content-end gap-1">
                      <ConfirmDeleteButton
                        itemLabel={y.name}
                        disabled={busyId === y.id || Boolean(deleteBlockReason(y))}
                        title={deleteBlockReason(y) ?? undefined}
                        onConfirm={() => remove(y.id)}
                      />
                      <ExpandToggleButton expanded={isExpanded(y.id)} onClick={() => toggleRow(y)} />
                    </div>
                  </CTableDataCell>
                </CTableRow>
                {isExpanded(y.id) && (
                  <CTableRow>
                    <CTableDataCell colSpan={columnCount} className="p-0">
                      {renderEditor(y.id)}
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

export default AquariumLightControlYearProfilesTab

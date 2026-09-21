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
import { cilArrowBottom, cilArrowTop } from '@coreui/icons'
import { request } from 'src/api/client'
import IconButton from 'src/components/IconButton'
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import AquariumProfileChart from './AquariumProfileChart'
import AquariumHierarchyPreview from './AquariumHierarchyPreview'

// "Week Profiles" tab (AGENTS_TO_DO.md 2026-09-12, Seasons/profile-
// hierarchy spec, step 3) - the first of three new levels above Day
// Profiles (Week/Month/Year Profiles). See
// migrations/014_create_weekly_profiles.sql's own header comment for
// the schema reasoning: always exactly 7 fixed slots, one per real
// weekday, in this same order - never added/removed/reordered by the
// UI, only which Day Profile sits in a slot changes.
// "common/plant" cell formatting (AGENTS_TO_DO.md 2026-09-19 - "Total"
// already split common/plant on Wh, but a Plant-heavy setup had no way
// to see its own Plant-only Max/Max Total, only its own Total split).
const formatSplit = (common, plant, hasPlantChannels, unit, digits) =>
  common == null
    ? '-'
    : hasPlantChannels && plant != null
      ? `${common.toFixed(digits)}${unit}/${plant.toFixed(digits)}${unit}`
      : `${common.toFixed(digits)}${unit}`

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const WEEKDAY_LABELS = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
}
const WEEKDAY_SHORT = { monday: 'Mo', tuesday: 'Tu', wednesday: 'We', thursday: 'Th', friday: 'Fr', saturday: 'Sa', sunday: 'Su' }

// One cell per weekday (Monday first, matching `WEEKDAYS`'s own fixed
// order) - each reads its own assigned Day Profile's already-cascaded
// MPT average, same "totalW/plantW = child's own total_wh/plant_wh
// divided by 24" convention `AquariumLightControlMonthProfilesTab.jsx`'s
// own `dayCells()` already established, just over 7 fixed slots
// instead of a variable-length covering-period lookup.
const weekCells = (periods, dailyProfiles) =>
  periods.map((p, i) => {
    const row = dailyProfiles?.find((d) => d.id === p.dailyProfileId)
    return {
      unit: i,
      totalW: row?.total_wh != null ? row.total_wh / 24 : 0,
      plantW: row?.plant_wh != null ? row.plant_wh / 24 : 0,
    }
  })

const emptyDraft = () => ({
  name: '',
  description: '',
  calcMethod: 'raw',
  periods: WEEKDAYS.map((weekday) => ({ weekday, dailyProfileId: null })),
})

const draftFromRow = (w) => ({
  name: w.name,
  description: w.description ?? '',
  calcMethod: w.calc_method,
  periods: w.periods,
})

const AquariumLightControlWeekProfilesTab = ({ process }) => {
  const mainChannels = process?.config?.mainChannels ?? []
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)
  const [weekProfiles, setWeekProfiles] = useState(null)
  const [dailyProfiles, setDailyProfiles] = useState(null)
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)

  const reload = () =>
    request('/weekly-profiles')
      .then(setWeekProfiles)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request('/light-programs').then(setDailyProfiles)
  }, [])

  // "Cannot delete the last remaining" proactive check, same convention
  // as every other profile tab's own `deleteBlockReason` - the API
  // already guards this (api.ts's own DELETE handler), including the
  // "used by a Month/Year Profile" case this client can't reach yet
  // (no UI to create that reference exists in this step).
  const deleteBlockReason = (w) => {
    if (weekProfiles.length <= 1) return 'Cannot delete the last remaining week profile'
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

  const toggleRow = (w) => {
    if (!isExpanded(w.id)) {
      setDrafts((d) => ({ ...d, [w.id]: draftFromRow(w) }))
    }
    toggleOne(w.id)
  }

  const updateDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  const setDay = (id, weekday, dailyProfileId) => {
    const draft = drafts[id]
    const periods = draft.periods.map((p) => (p.weekday === weekday ? { ...p, dailyProfileId } : p))
    updateDraft(id, { periods })
  }

  // "Зміна темплейтів між днями. Поточний день назад а той, що там
  // був - вперед. Так, як в Programs." (2026-09-12 Q&A) - swaps which
  // `dailyProfileId` sits in two ADJACENT slots. Never touches the
  // `weekday` labels themselves - Monday stays array index 0 always.
  const swapDays = (id, index, direction) => {
    const draft = drafts[id]
    const otherIndex = index + direction
    if (otherIndex < 0 || otherIndex >= draft.periods.length) return
    const periods = [...draft.periods]
    const a = periods[index].dailyProfileId
    const b = periods[otherIndex].dailyProfileId
    periods[index] = { ...periods[index], dailyProfileId: b }
    periods[otherIndex] = { ...periods[otherIndex], dailyProfileId: a }
    updateDraft(id, { periods })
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
        await request('/weekly-profiles', { method: 'POST', body })
        cancelNew()
      } else {
        await request(`/weekly-profiles/${id}`, { method: 'PATCH', body })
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
      await request(`/weekly-profiles/${id}`, { method: 'DELETE' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  if (!weekProfiles || !dailyProfiles) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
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
          totalUnits={7}
          cellUnits={1}
          cells={weekCells(draft.periods, dailyProfiles)}
          maxPower={maxPower}
          showPlantLine={hasPlantChannels}
          smooth={draft.calcMethod === 'smooth'}
          formatUnitLabel={(u) => WEEKDAY_SHORT[WEEKDAYS[u % 7]]}
          majorUnits={[0, 1, 2, 3, 4, 5, 6, 7]}
        />

        <div className="mb-2">
          {draft.periods.map((p, i) => {
            // Item 2 (AGENTS_TO_DO.md 2026-09-20, cascaded conflict
            // propagation) - a period referencing an already-conflicted
            // Day Profile INHERITS that status (static background, not
            // the live blink Day Profiles' own editor uses - there's no
            // curve/spectrum combination being chosen HERE, just which
            // child to reference, so this is reporting an EXISTING
            // conflict, not catching a fresh one being introduced).
            const referencedConflict = p.dailyProfileId != null && dailyProfiles.find((dp) => dp.id === p.dailyProfileId)?.has_conflict
            return (
            <div key={p.weekday} className="d-flex align-items-center gap-2 mb-2">
              <span className="small text-truncate" style={{ width: '6rem', flex: '0 0 auto' }}>
                {WEEKDAY_LABELS[p.weekday]}
              </span>
              <div
                className="flex-grow-1"
                // A plain background color sits BEHIND `<select>`'s own
                // opaque one and never shows - a box-shadow ring (same
                // technique Day Profiles' own `aq-clip-blink` uses, just
                // static, no animation - this isn't catching a mistake
                // being made live, just reporting an inherited one) sits
                // on top and is always visible regardless of theme.
                style={referencedConflict ? { boxShadow: '0 0 0 2px var(--cui-danger, #e55353)', borderRadius: '0.25rem' } : undefined}
                title={referencedConflict ? 'This day references a Day Profile that already has a conflicting period.' : undefined}
              >
                <CFormSelect
                  size="sm"
                  value={p.dailyProfileId ?? ''}
                  onChange={(e) => setDay(id, p.weekday, e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">- none -</option>
                  {dailyProfiles.map((dp) => (
                    <option key={dp.id} value={dp.id}>
                      {dp.name}
                    </option>
                  ))}
                </CFormSelect>
              </div>
              <IconButton
                icon={cilArrowTop}
                size="sm"
                center
                disabled={i === 0}
                ariaLabel={`Swap ${WEEKDAY_LABELS[p.weekday]} with previous day`}
                title="Swap with previous day"
                onClick={() => swapDays(id, i, -1)}
              />
              <IconButton
                icon={cilArrowBottom}
                size="sm"
                center
                disabled={i === draft.periods.length - 1}
                ariaLabel={`Swap ${WEEKDAY_LABELS[p.weekday]} with next day`}
                title="Swap with next day"
                onClick={() => swapDays(id, i, 1)}
              />
            </div>
            )
          })}
        </div>

        <div className="d-flex justify-content-end align-items-center gap-2 my-1">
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
                  New week profile
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={columnCount} className="p-0">
                  {renderEditor('new')}
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {weekProfiles.map((w) => {
            const noBorderWhenExpanded = isExpanded(w.id) ? 'border-bottom-0' : undefined
            return (
              <React.Fragment key={w.id}>
                <CTableRow color={w.has_conflict ? 'warning' : undefined}>
                  <CTableDataCell className={noBorderWhenExpanded}>{w.name}</CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <div
                      style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={w.description || ''}
                    >
                      {w.description}
                    </div>
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <AquariumHierarchyPreview
                      cells={weekCells(w.periods, dailyProfiles)}
                      totalUnits={7}
                      maxPower={maxPower}
                      showPlantLine={hasPlantChannels}
                    />
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <CBadge color={w.calc_method === 'smooth' ? 'info' : 'secondary'}>
                      {w.calc_method === 'smooth' ? 'Smooth' : 'Raw'}
                    </CBadge>
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(w.max_watts, w.plant_max_watts, hasPlantChannels, 'W', 1)}
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(w.total_wh, w.plant_wh, hasPlantChannels, 'Wh', 0)}
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    {formatSplit(w.max_total_wh, w.plant_max_total_wh, hasPlantChannels, 'Wh', 0)}
                  </CTableDataCell>
                  <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                    <div className="d-flex justify-content-end gap-1">
                      <ConfirmDeleteButton
                        itemLabel={w.name}
                        disabled={busyId === w.id || Boolean(deleteBlockReason(w))}
                        title={deleteBlockReason(w) ?? undefined}
                        onConfirm={() => remove(w.id)}
                      />
                      <ExpandToggleButton expanded={isExpanded(w.id)} onClick={() => toggleRow(w)} />
                    </div>
                  </CTableDataCell>
                </CTableRow>
                {isExpanded(w.id) && (
                  <CTableRow>
                    <CTableDataCell colSpan={columnCount} className="p-0">
                      {renderEditor(w.id)}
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

export default AquariumLightControlWeekProfilesTab

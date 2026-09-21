import React, { useEffect, useState } from 'react'
import {
  CAlert,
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
const CHART_STUB_HEIGHT = 196

// Jan->Dec day counts, Feb given as 29 - same permissive-for-leap-days
// reasoning as the API's own `MONTH_DAYS` (api.ts) - real membership on
// any given real year is ordinary date-range comparison at DMCTW-
// compute time, not this table's concern; this table only bounds valid
// mm/dd and orders periods against each other.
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

const AquariumLightControlYearProfilesTab = () => {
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

  const addPeriod = (id) => {
    const draft = drafts[id]
    const last = draft.periods[draft.periods.length - 1]
    const lastDoy = dayOfYear(last.startMonth, last.startDay)
    if (lastDoy >= 366) return
    const { startMonth, startDay } = fromDayOfYear(lastDoy + 1)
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

        <div
          className="mb-2 d-flex align-items-center justify-content-center text-body-secondary small"
          style={{ height: CHART_STUB_HEIGHT, background: '#000', borderRadius: 4 }}
        >
          Chart coming soon
        </div>

        <CTable responsive className="table-no-last-border mb-2">
          <CTableHead>
            <CTableRow>
              <CTableHeaderCell style={{ width: 0 }}>mm/dd</CTableHeaderCell>
              <CTableHeaderCell style={{ width: 0 }}>Type</CTableHeaderCell>
              <CTableHeaderCell>Template</CTableHeaderCell>
              <CTableHeaderCell className="text-end" style={{ width: 0 }} />
            </CTableRow>
          </CTableHead>
          <CTableBody>
            {draft.periods.map((p, i) => (
              <CTableRow key={i}>
                <CTableDataCell style={{ whiteSpace: 'nowrap', width: 0 }}>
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
                <CTableDataCell style={{ width: 0 }}>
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
                <CTableDataCell>
                  <CFormSelect
                    size="sm"
                    value={p.templateId ?? ''}
                    onChange={(e) => setPeriodTemplate(id, i, e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">- none -</option>
                    {listForType(p.type).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </CFormSelect>
                </CTableDataCell>
                <CTableDataCell className="text-end" style={{ width: 0 }}>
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
            ))}
          </CTableBody>
        </CTable>
        <div className="mb-2">
          <CButton size="sm" variant="outline" color="secondary" disabled={!canAddPeriod(draft)} onClick={() => addPeriod(id)}>
            Add Period
          </CButton>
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

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CTable responsive className="table-no-last-border mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell>Name</CTableHeaderCell>
            <CTableHeaderCell>Description</CTableHeaderCell>
            <CTableHeaderCell>Periods</CTableHeaderCell>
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
                <CTableDataCell colSpan={4} className="text-body-secondary small border-bottom-0">
                  New year profile
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={4} className="p-0">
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
                <CTableRow>
                  <CTableDataCell className={noBorderWhenExpanded}>{y.name}</CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <div
                      style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={y.description || ''}
                    >
                      {y.description}
                    </div>
                  </CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <div
                      style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={summary}
                    >
                      {summary}
                    </div>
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
                    <CTableDataCell colSpan={4} className="p-0">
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

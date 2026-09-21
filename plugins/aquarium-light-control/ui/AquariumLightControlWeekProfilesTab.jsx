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
import { cilArrowBottom, cilArrowTop } from '@coreui/icons'
import { request } from 'src/api/client'
import IconButton from 'src/components/IconButton'
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import { BORDER_GREY } from './theme'

// "Week Profiles" tab (AGENTS_TO_DO.md 2026-09-12, Seasons/profile-
// hierarchy spec, step 3) - the first of three new levels above Day
// Profiles (Week/Month/Year Profiles). See
// migrations/014_create_weekly_profiles.sql's own header comment for
// the schema reasoning: always exactly 7 fixed slots, one per real
// weekday, in this same order - never added/removed/reordered by the
// UI, only which Day Profile sits in a slot changes.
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

const AquariumLightControlWeekProfilesTab = () => {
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

  const dailyProfileName = (id) => dailyProfiles?.find((p) => p.id === id)?.name ?? null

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

        <div className="mb-2">
          {draft.periods.map((p, i) => (
            <div key={p.weekday} className="d-flex align-items-center gap-2 mb-2">
              <span className="small text-truncate" style={{ width: '6rem', flex: '0 0 auto' }}>
                {WEEKDAY_LABELS[p.weekday]}
              </span>
              <CFormSelect
                size="sm"
                className="flex-grow-1"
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
          ))}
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
            <CTableHeaderCell>Days</CTableHeaderCell>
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
                  New week profile
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={4} className="p-0">
                  {renderEditor('new')}
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {weekProfiles.map((w) => {
            const noBorderWhenExpanded = isExpanded(w.id) ? 'border-bottom-0' : undefined
            return (
              <React.Fragment key={w.id}>
                <CTableRow>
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
                    <div className="d-flex gap-1">
                      {w.periods.map((p) => (
                        <span
                          key={p.weekday}
                          title={`${WEEKDAY_LABELS[p.weekday]}: ${dailyProfileName(p.dailyProfileId) ?? 'unassigned'}`}
                          className="small text-center"
                          style={{
                            width: '1.6rem',
                            height: '1.6rem',
                            lineHeight: '1.6rem',
                            borderRadius: '50%',
                            border: `1px solid ${BORDER_GREY}`,
                            color: p.dailyProfileId ? undefined : 'var(--cui-secondary-color)',
                            backgroundColor: p.dailyProfileId ? 'var(--cui-info-bg-subtle)' : undefined,
                          }}
                        >
                          {WEEKDAY_SHORT[p.weekday]}
                        </span>
                      ))}
                    </div>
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
                    <CTableDataCell colSpan={4} className="p-0">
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

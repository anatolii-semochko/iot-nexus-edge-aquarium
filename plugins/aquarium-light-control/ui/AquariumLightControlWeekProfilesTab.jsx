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
import { NarrowFields, WIDE_ONLY, cx } from 'src/components/table/narrow'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import AquariumProfileChart from './AquariumProfileChart'
import AquariumHierarchyPreview from './AquariumHierarchyPreview'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-control')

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
// Item 1 (AGENTS_TO_DO.md 2026-09-20) - each value gets its OWN title,
// not one combined title spanning both (a mouse hovering "25.0W" should
// only ever explain "25.0W", never the "80.0W" next to it). No cursor
// override anywhere here - `title` alone doesn't change it, and the
// user was explicit this must stay the plain pointer/default cursor.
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

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const WEEKDAY_LABELS = {
  monday: t('Monday'),
  tuesday: t('Tuesday'),
  wednesday: t('Wednesday'),
  thursday: t('Thursday'),
  friday: t('Friday'),
  saturday: t('Saturday'),
  sunday: t('Sunday'),
}
const WEEKDAY_SHORT = { monday: t('Mo'), tuesday: t('Tu'), wednesday: t('We'), thursday: t('Th'), friday: t('Fr'), saturday: t('Sa'), sunday: t('Su') }
// Diagram-only axis order (AGENTS_TO_DO.md 2026-09-21 - "На нулі має
// бути Su. На першій роздільній лінії - Mo") - the data model/editor
// rows above stay Monday-first (`WEEKDAYS`, unchanged - the schema's
// own fixed slot order), but the big diagram's own axis now starts on
// Sunday, matching the same 0-based-origin convention Day/Month/Year's
// diagrams all settled on this same round. Only this local array
// changes; `periods`' own start/end positions stay plain `0..6`
// (unaffected by which weekday sits where - a period's `start` IS its
// axis unit already, the rotation only changes which LABEL text and
// which row's hover-highlight maps to which unit).
const DIAGRAM_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']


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
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)
  const [weekProfiles, setWeekProfiles] = useState(null)
  const [dailyProfiles, setDailyProfiles] = useState(null)
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  // Item 5 (AGENTS_TO_DO.md 2026-09-20) - same `{id, index}` shape/
  // mouse-driven pattern Month/Year Profiles' own period rows already
  // use to link a hovered row to the diagram's own highlight.
  const [hoveredPeriod, setHoveredPeriod] = useState(null)
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)

  const reload = () =>
    request(`/weekly-profiles?processId=${process.id}`)
      .then(setWeekProfiles)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request(`/light-programs?processId=${process.id}`).then(setDailyProfiles)
  }, [process.id])

  // "Cannot delete the last remaining" proactive check, same convention
  // as every other profile tab's own `deleteBlockReason` - the API
  // already guards this (api.ts's own DELETE handler), including the
  // "used by a Month/Year Profile" case this client can't reach yet
  // (no UI to create that reference exists in this step).
  const deleteBlockReason = (w) => {
    if (weekProfiles.length <= 1) return t('Cannot delete the last remaining week profile')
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
        await request(`/weekly-profiles?processId=${process.id}`, { method: 'POST', body })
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
    // Item 1 (AGENTS_TO_DO.md 2026-09-20) - the footer's own one-line
    // conflict summary - which days reference an already-conflicted Day
    // Profile (inherited, same `referencedConflict` check each period
    // row already runs for its own ring - not recomputed twice, just
    // aggregated here for the summary).
    const conflictingDayLabels = draft.periods
      .filter((p) => p.dailyProfileId != null && dailyProfiles.find((dp) => dp.id === p.dailyProfileId)?.has_conflict)
      .map((p) => WEEKDAY_LABELS[p.weekday])
      .join(', ')
    return (
      <div className="py-1 px-2">
        <div className="mb-2 d-flex gap-2">
          <CFormInput
            size="sm"
            className="flex-grow-1"
            placeholder={t('Name')}
            value={draft.name}
            onChange={(e) => updateDraft(id, { name: e.target.value })}
          />
          <span className="text-body-secondary small text-nowrap align-self-center">{t('Calc:')}</span>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            value={draft.calcMethod}
            onChange={(e) => updateDraft(id, { calcMethod: e.target.value })}
          >
            <option value="raw">{t('Raw')}</option>
            <option value="smooth">{t('Smooth')}</option>
          </CFormSelect>
        </div>
        <CFormTextarea
          className="mb-2"
          size="sm"
          rows={2}
          placeholder={t('Description')}
          value={draft.description}
          onChange={(e) => updateDraft(id, { description: e.target.value })}
        />

        <AquariumProfileChart
          totalUnits={7}
          showCurve={false}
          // Item 3 (AGENTS_TO_DO.md 2026-09-20) - period-boundary lines
          // between weekdays, same as Day/Month/Year Profiles' own big
          // diagrams already have - one period per weekday slot here,
          // so `start`/`end` are just the slot's own index (no real-
          // calendar conversion needed, unlike Year's own `dayOfYear`).
          periods={draft.periods.map((p, i) => ({ start: i, end: i + 1 }))}
          hoveredIndex={hoveredPeriod?.id === id ? (hoveredPeriod.index + 1) % 7 : null}
          formatUnitLabel={(u) => WEEKDAY_SHORT[DIAGRAM_WEEKDAYS[u % 7]]}
          majorUnits={[0, 1, 2, 3, 4, 5, 6, 7]}
        />

        {(() => {
          // Item 4 (AGENTS_TO_DO.md 2026-09-20) - same two-column split
          // Day Profiles' own periods table already uses, just no "+1
          // for the Add Period slot" (a Week's own periods are always
          // exactly the 7 fixed weekday slots - AGENTS.md's own schema
          // note - nothing to add/remove here).
          const colSize = Math.ceil(draft.periods.length / 2)
          // Fix (AGENTS_TO_DO.md 2026-09-20, "Візьми повністю всі стилі
          // з Year/Month і застосуй в Week Profiles Periods Table") -
          // two prior attempts at matching Month/Year's own row look by
          // hand (a border accent, then manual padding+background on
          // plain flex `<div>`s) each introduced their own new visual
          // bug (a shadow smear, then a bloated conflict ring + wrong
          // row height) because a hand-rebuilt approximation keeps
          // drifting from the real thing. This now reuses the SAME
          // `<CTable small borderless>`/`<CTableRow>`/`<CTableDataCell>`
          // structure Month/Year's own `renderMonthPeriodRow`/
          // `renderYearPeriodRow` use, cell-by-cell - not a lookalike,
          // the actual same DOM/CSS, so row height and the conflict
          // ring's own proportions (CoreUI's own cell padding, no
          // manual padding added) are identical by construction, not by
          // careful copying.
          const renderWeekdayRow = (p, i) => {
            // Item 2 (AGENTS_TO_DO.md 2026-09-20, cascaded conflict
            // propagation) - a period referencing an already-conflicted
            // Day Profile INHERITS that status (static background, not
            // the live blink Day Profiles' own editor uses - there's no
            // curve/spectrum combination being chosen HERE, just which
            // child to reference, so this is reporting an EXISTING
            // conflict, not catching a fresh one being introduced).
            const referencedConflict = p.dailyProfileId != null && dailyProfiles.find((dp) => dp.id === p.dailyProfileId)?.has_conflict
            // Item 5/6 (AGENTS_TO_DO.md 2026-09-20) - same `--cui-
            // warning` amber the diagram's own hoveredIndex rect uses,
            // applied per `<CTableDataCell>` (not the `<CTableRow>`
            // itself - each cell paints its own opaque white background
            // on top, the same reason Month/Year Profiles moved theirs
            // there too).
            const isHovered = hoveredPeriod?.id === id && hoveredPeriod?.index === i
            const hoverBg = isHovered ? 'rgba(255, 193, 7, 0.18)' : undefined
            return (
              <CTableRow
                key={p.weekday}
                onMouseEnter={() => setHoveredPeriod({ id, index: i })}
                onMouseLeave={() => setHoveredPeriod((h) => (h?.id === id ? null : h))}
              >
                <CTableDataCell style={{ whiteSpace: 'nowrap', width: 0, backgroundColor: hoverBg }}>
                  {WEEKDAY_LABELS[p.weekday]}
                </CTableDataCell>
                <CTableDataCell style={{ backgroundColor: hoverBg }}>
                  <div
                    style={referencedConflict ? { boxShadow: '0 0 0 2px var(--cui-danger, #e55353)', borderRadius: '0.25rem' } : undefined}
                    title={referencedConflict ? t('This day references a Day Profile that already has a conflicting period.') : undefined}
                  >
                    <CFormSelect
                      size="sm"
                      value={p.dailyProfileId ?? ''}
                      onChange={(e) => setDay(id, p.weekday, e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="">{t('- none -')}</option>
                      {dailyProfiles.map((dp) => (
                        <option key={dp.id} value={dp.id}>
                          {dp.name}
                        </option>
                      ))}
                    </CFormSelect>
                  </div>
                </CTableDataCell>
                <CTableDataCell className="text-end" style={{ width: 0, backgroundColor: hoverBg }}>
                  <div className="d-flex justify-content-end">
                    <IconButton
                      icon={cilArrowTop}
                      size="sm"
                      variant="ghost"
                      disabled={i === 0}
                      ariaLabel={t('Swap {{v0}} with previous day', { v0: WEEKDAY_LABELS[p.weekday] })}
                      title={t('Swap with previous day')}
                      onClick={() => swapDays(id, i, -1)}
                    />
                    <IconButton
                      icon={cilArrowBottom}
                      size="sm"
                      variant="ghost"
                      disabled={i === draft.periods.length - 1}
                      ariaLabel={t('Swap {{v0}} with next day', { v0: WEEKDAY_LABELS[p.weekday] })}
                      title={t('Swap with next day')}
                      onClick={() => swapDays(id, i, 1)}
                    />
                  </div>
                </CTableDataCell>
              </CTableRow>
            )
          }
          return (
            <div className="d-flex gap-2 mb-2">
              <CTable small borderless className="mb-0" style={{ flex: 1 }}>
                <CTableBody>{draft.periods.slice(0, colSize).map((p, i) => renderWeekdayRow(p, i))}</CTableBody>
              </CTable>
              <CTable small borderless className="mb-0" style={{ flex: 1 }}>
                <CTableBody>{draft.periods.slice(colSize).map((p, i) => renderWeekdayRow(p, colSize + i))}</CTableBody>
              </CTable>
            </div>
          )
        })()}

        <div className="d-flex align-items-center gap-2 my-1">
          {conflictingDayLabels && (
            // Fix (AGENTS_TO_DO.md 2026-09-20, "не повідомляє, що за
            // конфлікт") - "Conflicting days: Monday" alone never said
            // WHAT was wrong. This level only ever INHERITS a conflict
            // from whichever Day Profile a weekday points at (that Day
            // Profile's own periods are the ones whose assigned
            // templates can't deliver the requested power) - spelled
            // out below instead of the bare day list.
            <div
              className="text-danger small text-truncate"
              style={{ flex: '1 1 auto', minWidth: 0 }}
              title={t('These days reference a Day Profile whose own assigned templates can\'t deliver the requested power: {{conflictingDayLabels}}', { conflictingDayLabels })}
            >
              {t('Referenced profiles can\'t deliver requested power on:')} {conflictingDayLabels}
            </div>
          )}
          <div className="d-flex align-items-center gap-2 ms-auto flex-shrink-0">
            <CButton size="sm" color="success" disabled={busyId === id} onClick={() => save(id)}>
              {t('Save')}
            </CButton>
            <CButton
              size="sm"
              variant="outline"
              color="secondary"
              disabled={busyId === id}
              onClick={() => (id === 'new' ? cancelNew() : toggleOne(id))}
            >
              {t('Cancel')}
            </CButton>
          </div>
        </div>
      </div>
    )
  }

  const columnCount = 7

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CTable responsive className="table-no-last-border mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell>{t('Name')}</CTableHeaderCell>
            <CTableHeaderCell>{t('Preview')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Smooth')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Max')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Total')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Max Total')}</CTableHeaderCell>
            <CTableHeaderCell className="text-end">
              <CButton size="sm" variant="outline" color="secondary" disabled={creating} onClick={startNew}>
                {t('Create')}
              </CButton>
            </CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {creating && (
            <React.Fragment key="new">
              <CTableRow active>
                <CTableDataCell colSpan={columnCount} className="text-body-secondary small border-bottom-0">
                  {t('New week profile')}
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
            const colSmooth = (
              <CBadge color={w.calc_method === 'smooth' ? 'info' : 'secondary'}>
                {w.calc_method === 'smooth' ? t('Smooth') : t('Raw')}
              </CBadge>
            )
            const colMax = formatSplit(
              w.max_watts,
              w.plant_max_watts,
              hasPlantChannels,
              'W',
              1,
              t('Peak power (W) any single day in this week could draw, across ALL channels - the highest across all 7 days.'),
              t('Peak power (W) any single day in this week could draw, from PLANT channels only - the highest across all 7 days.'),
            )
            const colTotal = formatSplit(
              w.total_wh,
              w.plant_wh,
              hasPlantChannels,
              'Wh',
              0,
              t('Energy (Wh) the tightest day in this week would deliver at its own native power, across ALL channels - a minimum across the 7 days, not an average, since Total/Day is one persistent dial.'),
              t('Energy (Wh) the tightest day in this week would deliver at its own native power, from PLANT channels only - a minimum across the 7 days, not an average.'),
            )
            const colMaxTotal = formatSplit(
              w.max_total_wh,
              w.plant_max_total_wh,
              hasPlantChannels,
              'Wh',
              0,
              t('The largest Total/Day (Wh) safe for EVERY day in this week, across ALL channels - the tightest (minimum) ceiling across all 7.'),
              t('The largest Total/Day (Wh) safe for EVERY day in this week, from PLANT channels only - the tightest (minimum) ceiling across all 7.'),
            )
            return (
              <React.Fragment key={w.id}>
                <CTableRow color={w.has_conflict ? 'warning' : undefined}>
                  <CTableDataCell title={w.description || undefined} className={noBorderWhenExpanded}>{w.name}</CTableDataCell>
                  <CTableDataCell className={noBorderWhenExpanded}>
                    <AquariumHierarchyPreview totalUnits={7} periodStarts={[1, 2, 3, 4, 5, 6]} />
                  </CTableDataCell>
                  <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colSmooth}</CTableDataCell>
                  <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colMax}</CTableDataCell>
                  <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colTotal}</CTableDataCell>
                  <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colMaxTotal}</CTableDataCell>
                  <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                    <div className="d-flex justify-content-end gap-1 ne-row-actions">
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
                      <NarrowFields
                        fields={[
                          { label: t('Smooth'), value: colSmooth },
                          { label: t('Max'), value: colMax },
                          { label: t('Total'), value: colTotal },
                          { label: t('Max Total'), value: colMaxTotal },
                        ]}
                      />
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

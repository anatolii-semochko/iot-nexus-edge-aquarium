import React, { useEffect, useState } from 'react'
import {
  CAlert,
  CButton,
  CFormInput,
  CFormRange,
  CFormTextarea,
  CSpinner,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { request } from 'src/api/client'
import NumericStepper from 'src/views/devices/NumericStepper'
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import { NarrowFields, WIDE_ONLY, cx } from 'src/components/table/narrow'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import DefaultToggle from './DefaultToggle'
import AquariumLightProfilePreview from './AquariumLightProfilePreview'
import AquariumTestStopButton from './AquariumTestStopButton'
import { DEFAULT_TEST_DURATION_SEC, startAquariumTest, stopAquariumTest, isSameTestTarget } from './aquariumTest'
import { BORDER_GREY } from './theme'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-light-control')

// Left-of-thumb fill for the channel regulator sliders (AGENTS_TO_DO.md
// 2026-09-06, "сіренький бар... замалювати кольором з конфігу, але
// тільки зліва від повзунка") - a plain two-stop `linear-gradient`,
// the standard cross-browser technique for a "filled range track" (no
// native browser support for it otherwise). Unfilled portion uses the
// same borderGrey as the rest of these forms, not a separate gray.
const channelRangeStyle = (color, percent) => ({
  background: `linear-gradient(to right, ${color} 0%, ${color} ${percent}%, ${BORDER_GREY} ${percent}%, ${BORDER_GREY} 100%)`,
  borderRadius: '1rem',
  height: '1rem'
})

// `channel_spectrum[i]` is stored as "% of the profile's own
// `basePowerWatts`" (AGENTS_TO_DO.md 2026-09-01, step 2's own
// architecture note - this is what `process.ts`/the Program diagram
// multiply against the CURRENT curve power, so it must stay a ratio,
// not an absolute value in the saved row). The EDITOR's own draft,
// though, keeps each enabled channel's absolute Watts directly
// (`channelWatts[i]`) as its one source of truth while editing
// (AGENTS_TO_DO.md 2026-09-06/07) - converted to/from `channel_spectrum`
// only at the two boundaries (loading a row into a draft, saving a
// draft back out). This is what makes "touching channel i never
// touches channel j" a literal, structural guarantee rather than
// something that has to hold up under floating-point round-tripping:
// with the old spectrum-percent draft, moving one channel meant
// re-deriving EVERY enabled channel's own stored percent against the
// new total, and even though the reconstructed Watts always came back
// out mathematically equal, the repeated re-derive (a) was needless
// work and (b) visibly jittered the untouched sliders under fast
// dragging (reported live) - a plain `array[i] = x` on a Watts array
// has no such failure mode, there is no round-trip to drift.
// "common/plant" cell formatting (AGENTS_TO_DO.md 2026-09-19 - "Total"
// already split common/plant on Wh, but a Plant-heavy setup had no way
// to see its own Plant-only Power/Max Total, only its own Total split).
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

const channelWattsFromRow = (t, mainChannels) =>
  mainChannels.map((_, i) => ((t.channel_spectrum?.[i] ?? 0) / 100) * t.base_power_watts)

const emptyDraft = (mainChannels) => ({
  name: '',
  icon: '',
  description: '',
  channelWatts: mainChannels.map(() => 0),
  // Disabled channels are never rendered/edited (AGENTS_TO_DO.md
  // 2026-09-06 filtering round) - their own stored percent must survive
  // a save completely untouched, so it's carried separately from the
  // live-edited `channelWatts` array rather than being reconstructed
  // (which would re-express it against a new total it was never meant
  // to be a ratio of).
  disabledSpectrum: mainChannels.map(() => 0),
})

const draftFromRow = (t, mainChannels) => ({
  name: t.name,
  icon: t.icon ?? '',
  description: t.description ?? '',
  channelWatts: channelWattsFromRow(t, mainChannels),
  disabledSpectrum: mainChannels.map((_, i) => t.channel_spectrum?.[i] ?? 0),
})

// "Light Profiles" tab (renamed from "Templates" 2026-09-01, Node
// Aquarium Light.txt's original item 3; table-with-expandable-rows
// redesign 2026-09-04, matching Nodes/Devices/Processes' own convention -
// `src/components/table/ExpandToggleButton.jsx` + `src/hooks/
// useExpandableRows.js`, both generic core primitives, not duplicated
// here). Each row can be independently expanded into its own inline
// editor - `drafts` (keyed by id) holds every currently-open row's own
// local edits, seeded from the confirmed record the moment a row
// expands, so more than one profile can be mid-edit at once without
// them clobbering each other. `icon`/`description` are both free-text,
// optional (nullable) - purely decorative, no meaning to the process
// itself. The 8 spectrum sliders' own NAME/COLOR come from
// `process.config.mainChannels` (this process instance's own channel
// setup), not stored per-profile - a profile only owns the numbers.
const AquariumLightControlTemplatesTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)
  const [templates, setTemplates] = useState(null)
  const [programs, setPrograms] = useState(null)
  const live = useProcessLiveState(process.id)
  const liveTest = live.metrics?.test ?? process.metrics?.test ?? null
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)
  // `NumericStepper` optimistically shows whatever was typed as soon as
  // it's committed, trusting the round-trip to confirm it (fine for
  // every OTHER caller, which never rejects a commit outright). Rule 3
  // below (AGENTS_TO_DO.md 2026-09-06) can refuse a Power increase
  // entirely - without this, the input would keep showing the refused
  // number forever instead of snapping back to the real one, since
  // `totalPower` (derived from `draft.channelWatts`) never actually
  // changed for the stepper's own prop-sync check to notice. Bumping
  // this on every attempt (accepted or not) and folding it into the
  // stepper's `key` forces a fresh instance that re-reads its initial
  // text straight from the current (true) value.
  const [powerEditNonce, setPowerEditNonce] = useState({})

  const reload = () =>
    request(`/light-templates?processId=${process.id}`)
      .then(setTemplates)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request(`/light-programs?processId=${process.id}`).then(setPrograms)
  }, [process.id])

  // "Delete-кнопка просто disabled з тултипом (чому)" (AGENTS_TO_DO.md
  // delete-protection Q&A) - the API already 409s on all three of these
  // (api.ts's own guards), this is the proactive UI half.
  const deleteBlockReason = (t) => {
    if (t.is_default) return tr('Cannot delete the default profile - set a different default first')
    if (templates.length <= 1) return tr('Cannot delete the last remaining profile')
    const usedBy = programs?.find((p) => p.periods.some((period) => period.lightProfileId === t.id))
    if (usedBy) return tr('Used by Program "{{name}}" - remove it from that period first', { name: usedBy.name })
    return null
  }

  const startNew = () => {
    setCreating(true)
    setDrafts((d) => ({ ...d, new: emptyDraft(mainChannels) }))
    setExpandedIds((ids) => [...ids, 'new'])
  }

  const cancelNew = () => {
    setCreating(false)
    setExpandedIds((ids) => ids.filter((id) => id !== 'new'))
  }

  const toggleRow = (t) => {
    if (!isExpanded(t.id)) {
      setDrafts((d) => ({ ...d, [t.id]: draftFromRow(t, mainChannels) }))
    }
    toggleOne(t.id)
  }

  const updateDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  // Dragging/typing a channel's own absolute Watts (AGENTS_TO_DO.md
  // 2026-09-06/07 - "перераховується ТІЛЬКИ ЗАГАЛЬНА ПОТУЖНІСТЬ, не
  // чіпаємо інші канали") - a plain single-index array write. Every
  // OTHER channel's own `channelWatts` entry is the SAME array element,
  // not a value re-derived to match it - there is nothing here that
  // could drift or jitter them, by construction.
  const setChannelWatts = (id, i, rawWatts) => {
    const draft = drafts[id]
    const clamped = Math.min(Math.max(rawWatts, 0), mainChannels[i].maxPowerWatts)
    const nextWatts = draft.channelWatts.map((w, idx) => (idx === i ? clamped : w))
    updateDraft(id, { channelWatts: nextWatts })
  }

  // Editing "Power" directly (AGENTS_TO_DO.md 2026-09-06 - "перераховуються
  // значення ВСІХ КАНАЛІВ з збереженням процентних пропорцій спектру") -
  // uniformly scale every enabled channel's own absolute Watts by the
  // SAME ratio, which is exactly what preserves their shares relative to
  // each other.
  //
  // Two distinct limits on an INCREASE (AGENTS_TO_DO.md 2026-09-07):
  // 1. Some channel is already AT its own 100% (`maxPowerWatts`) before
  //    the edit even starts - it physically cannot grow at all, so ANY
  //    increase would force a non-uniform rescale (some channels grow,
  //    this one can't) and quietly distort the spectrum. Refused
  //    outright, no state change - "це має бути свідомою операцією
  //    користувача" (the user's own words: this must be a conscious
  //    action, not something the stepper silently decides). No error
  //    banner for this either (explicit follow-up instruction - only
  //    the Power stepper's own "+" button reads as disabled via
  //    `canIncreasePower` below, nothing gets shown as a block of text).
  // 2. No channel is saturated YET, but the requested total would push
  //    one past its own max if scaled by the full requested ratio. The
  //    fix here (found live - typing Power=200 on a 6-channel profile
  //    drove 4 different channels to their own ceiling simultaneously,
  //    each clamped independently and no longer proportional to the
  //    others - "спектр зламався") is to pick the SINGLE tightest
  //    channel first (the smallest `maxPowerWatts / currentWatts` across
  //    all channels) and cap the WHOLE scale-up at that one ratio,
  //    rather than scaling by the full requested ratio and clamping each
  //    channel independently afterward. Every channel then scales by the
  //    exact same factor - the spectrum shape survives perfectly, and at
  //    most the single limiting channel ends up exactly at its own
  //    ceiling. Power itself silently settles at whatever that capped
  //    ratio actually delivers, not the requested number - no error
  //    banner for this case (explicit user instruction: correctly
  //    limiting it is enough, no need to explain why).
  const setTotalPower = (id, newPower) => {
    setPowerEditNonce((n) => ({ ...n, [id]: (n[id] ?? 0) + 1 }))
    const draft = drafts[id]
    const enabledIdx = mainChannels.map((_, idx) => idx).filter((idx) => mainChannels[idx].enabled)
    if (enabledIdx.length === 0) return

    const oldWatts = enabledIdx.map((idx) => draft.channelWatts[idx])
    const oldTotal = oldWatts.reduce((a, b) => a + b, 0)

    // Nothing to preserve a ratio OF yet - split the request evenly
    // across enabled channels instead, each clamped to its own max.
    if (oldTotal <= 0) {
      const share = Math.max(newPower, 0) / enabledIdx.length
      const nextWatts = draft.channelWatts.map((w, idx) =>
        mainChannels[idx]?.enabled ? Math.min(share, mainChannels[idx].maxPowerWatts) : w,
      )
      setError(null)
      updateDraft(id, { channelWatts: nextWatts })
      return
    }

    const requestedRatio = newPower / oldTotal
    let actualRatio = requestedRatio

    if (requestedRatio > 1) {
      const saturatedK = oldWatts.findIndex((w, k) => w >= mainChannels[enabledIdx[k]].maxPowerWatts - 1e-6)
      if (saturatedK !== -1) {
        return
      }
      enabledIdx.forEach((idx, k) => {
        if (oldWatts[k] <= 0) return
        const channelRatio = mainChannels[idx].maxPowerWatts / oldWatts[k]
        actualRatio = Math.min(actualRatio, channelRatio)
      })
    }

    const nextWatts = draft.channelWatts.map((w, idx) => (mainChannels[idx]?.enabled ? w * actualRatio : w))
    setError(null)
    updateDraft(id, { channelWatts: nextWatts })
  }

  // Converts the draft's own live editing shape (`channelWatts`, plain
  // absolute values) back into the API's stored shape (`basePowerWatts`
  // + `channelSpectrum`, a ratio) - the one place this happens, right at
  // the save boundary. Disabled channels pass through `disabledSpectrum`
  // completely unrecomputed - re-expressing them against the new total
  // would silently change a value the user never touched (they aren't
  // rendered/editable at all - AGENTS_TO_DO.md 2026-09-06 filtering
  // round).
  const draftToPayload = (draft) => {
    const basePowerWatts = mainChannels.reduce(
      (sum, c, idx) => (c.enabled ? sum + draft.channelWatts[idx] : sum),
      0,
    )
    const channelSpectrum = mainChannels.map((c, idx) =>
      c.enabled ? (basePowerWatts > 0 ? (draft.channelWatts[idx] / basePowerWatts) * 100 : 0) : draft.disabledSpectrum[idx],
    )
    return { name: draft.name, icon: draft.icon, description: draft.description, basePowerWatts, channelSpectrum }
  }

  const save = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      const body = JSON.stringify(draftToPayload(drafts[id]))
      if (id === 'new') {
        await request(`/light-templates?processId=${process.id}`, { method: 'POST', body })
        cancelNew()
      } else {
        await request(`/light-templates/${id}`, { method: 'PATCH', body })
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
      await request(`/light-templates/${id}`, { method: 'DELETE' })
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
      await request(`/light-templates/${id}/set-default`, { method: 'POST' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  // Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - list row Play applies
  // the SAVED template statically ("Play включає статично поточний
  // спектральний темплейт"), same shared default duration Day Curves'
  // own list row uses.
  const testTemplate = (id) =>
    startAquariumTest(process.id, { kind: 'template', templateId: id, durationMs: DEFAULT_TEST_DURATION_SEC * 1000 })

  if (!templates || !programs) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
    const enabledChannels = mainChannels.map((channel, i) => ({ channel, i })).filter(({ channel }) => channel.enabled)
    const totalPower = mainChannels.reduce((sum, c, idx) => (c.enabled ? sum + draft.channelWatts[idx] : sum), 0)
    // Mirrors Rule 1's own saturation check in `setTotalPower` - drives
    // the Power stepper's own "+" button instead of a rejected commit +
    // error banner (AGENTS_TO_DO.md 2026-09-07, direct instruction: only
    // disable the button, never show an error block for this).
    const canIncreasePower = !enabledChannels.some(({ channel, i }) => draft.channelWatts[i] >= channel.maxPowerWatts - 1e-6)
    // Test/Stop epic - "динамічно" (AGENTS_TO_DO.md 2026-09-21 spec's
    // own words) means whatever is CURRENTLY in the form (a snapshot at
    // the moment Test is clicked), contrasted with the list row's own
    // "статично" saved-template apply above - not a continuously-
    // re-applied live stream while dragging, which `startTest`'s own
    // static one-shot write doesn't support anyway (re-clicking Test
    // after a slider move re-snapshots). `draftToPayload` already
    // converts the draft's own absolute-Watts shape into
    // `basePowerWatts`/`channelSpectrum` at the save boundary - reused
    // here for the SAME conversion, just not persisted.
    const { basePowerWatts, channelSpectrum } = draftToPayload(draft)
    const isTestingThis = isSameTestTarget(liveTest, 'liveSpectrum')
    return (
      <div className="py-1 px-2">
        {/* "як в Day Profiles" layout (AGENTS_TO_DO.md 2026-09-21) - left
            column (wider than 50%) stacks two rows (Icon+Name, then
            Preview+Power+Test), right column (narrower than 50%) holds
            Description - same 2:1 ratio Day Curves'/Day Profiles' own
            editors use. */}
        <div className="mb-2 d-flex gap-2">
          <div className="d-flex flex-column gap-2" style={{ flex: 2 }}>
            <div className="d-flex align-items-center gap-2">
              <CFormInput
                size="sm"
                style={{ width: '4rem' }}
                placeholder={tr('Icon')}
                value={draft.icon}
                onChange={(e) => updateDraft(id, { icon: e.target.value })}
              />
              <CFormInput
                size="sm"
                className="flex-grow-1"
                placeholder={tr('Name')}
                value={draft.name}
                onChange={(e) => updateDraft(id, { name: e.target.value })}
              />
            </div>
            <div className="d-flex align-items-center gap-2">
              <AquariumLightProfilePreview channelWatts={draft.channelWatts} mainChannels={mainChannels} />
              <span className="text-body-secondary small text-nowrap">{tr('Power:')}</span>
              <NumericStepper
                key={`power-${id}-${powerEditNonce[id] ?? 0}`}
                value={totalPower}
                step={0.5}
                min={0}
                editable
                incrementDisabled={!canIncreasePower}
                onCommit={(v) => setTotalPower(id, v)}
              />
              <AquariumTestStopButton
                active={isTestingThis}
                disabled={id === 'new'}
                onStart={() =>
                  startAquariumTest(process.id, {
                    kind: 'liveSpectrum',
                    channelSpectrum,
                    basePowerWatts,
                    durationMs: DEFAULT_TEST_DURATION_SEC * 1000,
                  })
                }
                onStop={() => stopAquariumTest(process.id)}
                label={draft.name || tr('Test')}
              />
            </div>
          </div>
          <CFormTextarea
            size="sm"
            rows={2}
            placeholder={tr('Description')}
            style={{ flex: 1, height: 'auto', resize: 'none' }}
            value={draft.description}
            onChange={(e) => updateDraft(id, { description: e.target.value })}
          />
        </div>

        <div className="mb-2">
          {enabledChannels.map(({ channel, i }) => {
            const watts = draft.channelWatts[i]
            const fillPercent = channel.maxPowerWatts > 0 ? (watts / channel.maxPowerWatts) * 100 : 0
            return (
              <div key={i} className="d-flex align-items-center gap-2 mb-2">
                <span
                  style={{
                    width: 18,
                    height: 18,
                    flex: '0 0 auto',
                    borderRadius: '50%',
                    border: `1px solid ${BORDER_GREY}`,
                    backgroundColor: channel.color,
                  }}
                />
                <span className="small text-truncate" style={{ width: '8rem', flex: '0 0 auto' }}>
                  {channel.name || tr('Channel {{v0}}', { v0: i + 1 })}
                </span>
                <CFormRange
                  className="channel-power-range flex-grow-1"
                  min={0}
                  max={channel.maxPowerWatts}
                  step={0.1}
                  value={watts}
                  style={channelRangeStyle(channel.color, fillPercent)}
                  onChange={(e) => setChannelWatts(id, i, Number(e.target.value))}
                />
                <span className="text-body-secondary small text-end" style={{ width: '3.5rem', flex: '0 0 auto' }}>
                  {watts.toFixed(1)}W
                </span>
              </div>
            )
          })}
        </div>

        <div className="d-flex justify-content-end align-items-center gap-2 my-1">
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
            <CTableHeaderCell className={WIDE_ONLY}>{tr('Icon')}</CTableHeaderCell>
            <CTableHeaderCell>{tr('Name')}</CTableHeaderCell>
            <CTableHeaderCell>{tr('Preview')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{tr('Power')}</CTableHeaderCell>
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
                <CTableDataCell colSpan={7} className="text-body-secondary small border-bottom-0">
                  {tr('New profile')}
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={7} className="p-0">
                  {renderEditor('new')}
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {templates.map((t) => {
            const noBorderWhenExpanded = isExpanded(t.id) ? 'border-bottom-0' : undefined
            const colPower = formatSplit(
              t.base_power_watts,
              t.plant_max_watts,
              hasPlantChannels,
              'W',
              1,
              tr('Constant power (W) this profile draws at every moment of the day, across ALL channels, at its own configured spectrum.'),
              tr('Constant power (W) this profile draws at every moment of the day, from PLANT channels only, at its own configured spectrum.'),
            )
            const colTotal = formatSplit(
              t.total_wh,
              t.plant_wh,
              hasPlantChannels,
              'Wh',
              0,
              tr('Energy (Wh) this profile would deliver over a full day at its own native power, across ALL channels, before any Total/Day scaling.'),
              tr('Energy (Wh) this profile would deliver over a full day at its own native power, from PLANT channels only, before any Total/Day scaling.'),
            )
            const colMaxTotal = formatSplit(
              t.max_total_wh,
              t.plant_max_total_wh,
              hasPlantChannels,
              'Wh',
              0,
              tr('The largest Total/Day (Wh) this profile could reach via uniform scaling, across ALL channels, before a channel\'s own power cap would distort the spectrum.'),
              tr('The largest Total/Day (Wh) this profile could reach via uniform scaling, from PLANT channels only, before a channel\'s own power cap would distort the spectrum.'),
            )
            return (
            <React.Fragment key={t.id}>
              <CTableRow>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)} style={{ fontSize: '1.1rem' }}>{t.icon}</CTableDataCell>
                <CTableDataCell title={t.description || undefined} className={noBorderWhenExpanded}>
                  {/* on a phone the icon goes before the name - no column of its own */}
                  {t.icon && <span className="d-md-none me-1">{t.icon}</span>}
                  {t.name}
                </CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>
                  <AquariumLightProfilePreview channelWatts={channelWattsFromRow(t, mainChannels)} mainChannels={mainChannels} />
                </CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colPower}</CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colTotal}</CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colMaxTotal}</CTableDataCell>
                <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                  <div className="d-flex justify-content-end gap-1 ne-row-actions">
                    <DefaultToggle active={t.is_default} disabled={busyId === t.id} onClick={() => setDefault(t.id)} />
                    <ConfirmDeleteButton
                      itemLabel={t.name}
                      disabled={busyId === t.id || Boolean(deleteBlockReason(t))}
                      title={deleteBlockReason(t) ?? undefined}
                      onConfirm={() => remove(t.id)}
                    />
                    <AquariumTestStopButton
                      active={isSameTestTarget(liveTest, 'template', t.id)}
                      onStart={() => testTemplate(t.id)}
                      onStop={() => stopAquariumTest(process.id)}
                      label={t.name}
                    />
                    <ExpandToggleButton expanded={isExpanded(t.id)} onClick={() => toggleRow(t)} />
                  </div>
                </CTableDataCell>
              </CTableRow>
              {isExpanded(t.id) && (
                <CTableRow>
                  <CTableDataCell colSpan={7} className="p-0">
                    <NarrowFields
                      fields={[
                        { label: tr('Power'), value: colPower },
                        { label: tr('Total'), value: colTotal },
                        { label: tr('Max Total'), value: colMaxTotal },
                      ]}
                    />
                    {renderEditor(t.id)}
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

export default AquariumLightControlTemplatesTab

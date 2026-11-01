import React, { useEffect, useState } from 'react'
import { CAlert, CButton, CCol, CRow, CSpinner } from '@coreui/react'
import { api } from 'src/api/client'
import { sortTimes, sortWindows } from '../../aquarium/services.ts'
import { NumberField, SelectField, TimeInput, TimesField, WindowsField } from '../../aquarium/ui/fields'
import { Field } from './tabs/formParts'
import NestedDialog from './NestedDialog'
import { configsOf, scheduleConflicts, scheduleOf } from './serviceModel'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// A service's schedule (AGENTS_TO_DO.md 2026-10-12; since 2026-10-14
// opened from Service -> Settings -> Schedules) - a popup over the Service
// popup. Each schedule is its module's own
// setting: filtration / heating / the internal filters - the services config; aeration, the
// water change, UV - the control config; CO2 and the fertilizers - their
// processes' configs. Rows a parent service doesn't cover are highlighted
// while editing; on Save the rows are sorted by time.

const NOTES = {
  filtration: t('When the circulation pump runs. By default all day.'),
  internalFilter: t('When this internal filter\'s pump runs. By default all day.'),
  heating: t('When the heater may heat (e.g. only on the night tariff). By default all day.'),
  aeration: t('When the air pump runs - in AUTO the fallback when the O2 sensor fails.'),
  waterExchange: t('The day\'s fresh water, split into equal doses at these times.'),
  co2: t('CO2 is never supplied in the dark.'),
  nutrition: t('One dose per channel a day, channels one after another.'),
  uv: t('When the UV lamp is on.'),
}

// services keeping their schedule in the services config
const ownSchedule = (id) => id === 'filtration' || id === 'heating' || id.startsWith('internalFilter')

// The editable part of the configs for one service.
const draftOf = (id, cfg) => {
  if (id.startsWith('internalFilter')) return { windows: cfg.services[id].schedule ?? [] }
  switch (id) {
    case 'filtration':
    case 'heating':
      return { windows: cfg.services[id].schedule ?? [] }
    case 'aeration':
      return { windows: cfg.control.aeration.windows }
    case 'waterExchange':
      return { times: cfg.control.waterChange.times }
    case 'co2':
      return { ...cfg.co2.window }
    case 'nutrition':
      return { ...cfg.dosing.timing }
    case 'uv':
      return { windows: cfg.control.uv.windows }
    default:
      return {}
  }
}

// The draft written back into a copy of the configs (for live conflicts and Save).
const applyDraft = (id, cfg, d) => {
  const next = { ...cfg, services: { ...cfg.services }, control: { ...cfg.control } }
  if (ownSchedule(id)) next.services[id] = { ...cfg.services[id], schedule: d.windows }
  if (id === 'aeration') next.control.aeration = { ...cfg.control.aeration, windows: d.windows }
  if (id === 'waterExchange') next.control.waterChange = { ...cfg.control.waterChange, times: d.times }
  if (id === 'uv') next.control.uv = { ...cfg.control.uv, windows: d.windows }
  if (id === 'co2') next.co2 = { ...cfg.co2, window: d }
  if (id === 'nutrition') next.dosing = { ...cfg.dosing, timing: d }
  return next
}

// The draft as it is saved - rows sorted by time.
const sorted = (d) => ({
  ...d,
  ...(d.windows && { windows: sortWindows(d.windows) }),
  ...(d.times && { times: sortTimes(d.times) }),
  ...(d.schedule && { schedule: sortWindows(d.schedule) }),
})

// `container` - the Service popup's `.modal` element (NestedDialog).
const ScheduleModal = ({ service, live, onClose, container }) => {
  const id = service?.id
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => {
    setError(null)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(id ? draftOf(id, configsOf(live)) : null)
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!service || !draft) return null
  const cfg = configsOf(live)
  const hasLight = Boolean(live.light)
  const edited = applyDraft(id, cfg, draft)
  const { rowConflicts } = scheduleConflicts(id, scheduleOf(id, edited, live), edited, live)
  const set = (changes) => setDraft({ ...draft, ...changes })

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const d = sorted(draft)
      const next = applyDraft(id, cfg, d)
      if (ownSchedule(id)) await api.setProcessConfig(live.control.id, { services: next.services })
      if (id === 'aeration') await api.setProcessConfig(live.control.id, { aeration: next.control.aeration })
      if (id === 'waterExchange') await api.setProcessConfig(live.control.id, { waterChange: next.control.waterChange })
      if (id === 'uv') await api.setProcessConfig(live.control.id, { uv: next.control.uv })
      if (id === 'co2') await api.setProcessConfig(live.co2.id, { window: next.co2.window })
      if (id === 'nutrition') await api.setProcessConfig(live.dosing.id, { timing: next.dosing.timing })
      setDraft(d)
      live.refresh()
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <NestedDialog
      container={container}
      title={t('{{name}} - Schedule', { name: service.name })}
      onClose={onClose}
      footer={
        <>
          <CButton color="secondary" variant="outline" onClick={onClose}>
            {t('Cancel')}
          </CButton>
          <CButton color="primary" disabled={busy} onClick={save} title={t('Save the {{name}} schedule', { name: service.name })}>
            {busy ? <CSpinner size="sm" /> : t('Save')}
          </CButton>
        </>
      }
    >
      <div className="d-flex flex-column gap-2">
        {error && <CAlert color="danger">{error}</CAlert>}
        <div className="form-text mt-0">{NOTES[id.startsWith('internalFilter') ? 'internalFilter' : id]}</div>
        {(ownSchedule(id) || id === 'aeration') && (
          <WindowsField label={t('Windows')} windows={draft.windows} onChange={(windows) => set({ windows })} conflicts={rowConflicts} />
        )}
        {id === 'waterExchange' && (
          <TimesField label={t('Dose times')} times={draft.times} onChange={(times) => set({ times })} conflicts={rowConflicts} />
        )}
        {id === 'uv' && (
          <WindowsField label={t('Windows')} windows={draft.windows} onChange={(windows) => set({ windows })} conflicts={rowConflicts} />
        )}
        {id === 'co2' &&
          (hasLight ? (
            <CRow className="g-3">
              <CCol sm={6}>
                <NumberField
                  label={t('Start before the light comes on')}
                  unit="min"
                  value={draft.startBeforeLightMin}
                  onChange={(v) => set({ startBeforeLightMin: v })}
                />
              </CCol>
              <CCol sm={6}>
                <NumberField
                  label={t('Stop before the light goes off')}
                  unit="min"
                  value={draft.stopBeforeLightEndMin}
                  onChange={(v) => set({ stopBeforeLightEndMin: v })}
                />
              </CCol>
            </CRow>
          ) : (
            <WindowsField
              label={t('Windows (no light attached)')}
              windows={draft.schedule}
              onChange={(schedule) => set({ schedule })}
              max={2}
              conflicts={rowConflicts}
            />
          ))}
        {id === 'nutrition' && (
          <>
            <SelectField
              label={t('When')}
              value={hasLight ? draft.mode : 'schedule'}
              onChange={(mode) => set({ mode })}
              options={[['schedule', t('At a set time')], ...(hasLight ? [['beforeLight', t('Before the light comes on')]] : [])]}
            />
            {!hasLight || draft.mode === 'schedule' ? (
              <Field label={t('Time')}>
                <TimeInput value={draft.time} onChange={(time) => set({ time })} />
              </Field>
            ) : (
              <NumberField
                label={t('Before the light comes on')}
                unit="min"
                value={draft.beforeLightMin}
                onChange={(v) => set({ beforeLightMin: v })}
              />
            )}
          </>
        )}
      </div>
    </NestedDialog>
  )
}

export default ScheduleModal

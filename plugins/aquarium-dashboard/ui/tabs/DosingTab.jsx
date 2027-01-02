import React, { useEffect, useState } from 'react'
import { CAlert, CFormInput, CFormSelect } from '@coreui/react'
import { api } from 'src/api/client'
import { roleRegistered } from '../../../aquarium/gauges.ts'
import { withControlDefaults } from '../../../aquarium/controlConfig.ts'
import { withDosingDefaults } from '../../../aquarium/dosingConfig.ts'
import { bottleCapacityMl, DEFAULT_EQUIPMENT } from '../../../aquarium/model.ts'
import { Field, FormCard, numOrNull, SaveRow, Unit } from './formParts'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Service -> Dosing (AGENTS_TO_DO.md 2026-10-12): how much each service
// supplies - the schedules (Control) say when. Cards only for what the
// aquarium's nodes register: the water exchange (with the fresh-water
// valve), the fertilizers (with the dosing module - the channels in use,
// Service -> Profile). Both are the modules' own settings (control
// `waterChange`, dosing `channels[].mode` / `dailyMl` / `mlPer100L` and `pauseSeconds`), the same
// values their settings pages edit. One Save. CO2 - its mode and target -
// is in Service -> Settings (2026-10-13: one place with the pH target).

const toForm = (live) => {
  const control = withControlDefaults(live.control?.config ?? {})
  const dosing = withDosingDefaults(live.dosing?.config ?? {})
  return {
    waterChange: { ...control.waterChange },
    channels: dosing.channels.map((c) => ({ mode: c.mode, dailyMl: c.dailyMl, mlPer100L: c.mlPer100L })),
    pauseSeconds: dosing.pauseSeconds,
  }
}

// A number input bound to `value`, '' while empty.
const Num = ({ value, onChange, label, step = 'any', min = 0 }) => (
  <CFormInput
    type="number"
    step={step}
    min={min}
    value={value ?? ''}
    aria-label={label}
    onChange={(e) => onChange(numOrNull(e.target.value))}
  />
)

/** Whether the aquarium has anything to dose (the Service popup shows the tab only then). */
export const hasDosing = (live) =>
  (Boolean(live.control) && roleRegistered(live.snap, 'fresh-water-valve')) || (Boolean(live.dosing) && Boolean(live.snap.dosing))

// `live` - useAquariumLive's result (a real aquarium only).
const DosingTab = ({ live }) => {
  const { snap } = live
  const [form, setForm] = useState(() => toForm(live))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  // the form loads once per aquarium - live reloads must not overwrite edits
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setForm(toForm(live)), [live.aquarium.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const registered = (role) => roleRegistered(snap, role)
  const shown = {
    water: Boolean(live.control) && registered('fresh-water-valve'),
    nutrients: Boolean(live.dosing) && Boolean(snap.dosing),
  }
  if (!Object.values(shown).some(Boolean)) return <CAlert color="info">{t('This aquarium has nothing to dose.')}</CAlert>

  const edit = (section, changes) => {
    setSaved(false)
    setForm({ ...form, [section]: { ...form[section], ...changes } })
  }
  const setChannel = (i, changes) => {
    setSaved(false)
    setForm({ ...form, channels: form.channels.map((c, j) => (j === i ? { ...c, ...changes } : c)) })
  }

  const eq = { ...DEFAULT_EQUIPMENT, ...(live.control?.config?.equipment ?? {}) }
  const dailyL = (eq.volumeL * (form.waterChange.dailyPercent ?? 0)) / 100
  const doses = Math.max(1, form.waterChange.times.length)
  const dosingCfg = withDosingDefaults(live.dosing?.config ?? {})
  const inUse = dosingCfg.channels.map((c, i) => ({ ...c, i })).filter((c) => c.enabled !== false)

  // a channel by the liters of fresh water - only where a meter counts them (or it is set so already)
  const hasMeter = registered('fresh-water-counter')
  const byWater = (i) => form.channels[i].mode === 'freshWater'

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const wc = form.waterChange
      if (shown.water && !(wc.dailyPercent >= 0 && wc.minSupplyBar >= 0 && wc.expectedLpm > 0))
        throw new Error('Water exchange: the daily share, supply pressure and flow must be set (flow above 0)')
      if (shown.nutrients && inUse.some((c) => !((byWater(c.i) ? form.channels[c.i].mlPer100L : form.channels[c.i].dailyMl) >= 0)))
        throw new Error('Fertilizers: every channel in use needs its amount')

      if (shown.water)
        await api.setProcessConfig(live.control.id, {
          waterChange: { ...withControlDefaults(live.control.config ?? {}).waterChange, ...wc },
        })
      if (shown.nutrients) {
        await api.setProcessConfig(live.dosing.id, {
          channels: dosingCfg.channels.map((c, i) => ({
            ...c,
            mode: form.channels[i].mode,
            dailyMl: form.channels[i].dailyMl ?? c.dailyMl,
            mlPer100L: form.channels[i].mlPer100L ?? c.mlPer100L,
          })),
          pauseSeconds: form.pauseSeconds ?? dosingCfg.pauseSeconds,
        })
      }
      setSaved(true)
      live.refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="d-flex flex-column gap-3">
      {error && <CAlert color="danger">{error}</CAlert>}

      {shown.water && (
        <FormCard title={t('Water exchange')} note={t('The daily fresh water, split into equal doses at the schedule\'s times (Control).')}>
          <Field
            label={t('Daily exchange')}
            hint={t('{{toFixed}} L a day of {{volumeL}} L - {{doses}} doses of {{toFixed2}} L', { toFixed: dailyL.toFixed(1), volumeL: eq.volumeL, doses, toFixed2: (dailyL / doses).toFixed(1) })}
          >
            <Unit unit={t('% of the volume')}>
              <Num
                value={form.waterChange.dailyPercent}
                onChange={(v) => edit('waterChange', { dailyPercent: v })}
                label={t('Daily exchange')}
                step={0.5}
              />
            </Unit>
          </Field>
          <Field label={t('Minimum supply pressure')} hint={t('A dose is skipped (error) below it.')}>
            <Unit unit="bar">
              <Num
                value={form.waterChange.minSupplyBar}
                onChange={(v) => edit('waterChange', { minSupplyBar: v })}
                label={t('Minimum supply pressure')}
                step={0.1}
              />
            </Unit>
          </Field>
          <Field label={t('Expected flow')} hint={t('Sets a dose\'s time limit (twice the expected time).')}>
            <Unit unit="L/min">
              <Num
                value={form.waterChange.expectedLpm}
                onChange={(v) => edit('waterChange', { expectedLpm: v })}
                label={t('Expected flow')}
                step={0.5}
              />
            </Unit>
          </Field>
        </FormCard>
      )}

      {shown.nutrients && (
        <FormCard
          title={t('Fertilizers')}
          note={t('The dose of each channel in use (Service -> Profile): once a day at the schedule\'s time (Control), or - a water conditioner - by the liters of fresh water, after every water change.')}
        >
          {inUse.length === 0 && <div className="text-body-secondary small">{t('No channel is in use.')}</div>}
          {inUse.map((c) => {
            const water = byWater(c.i)
            const ml = water ? (dailyL * (form.channels[c.i].mlPer100L ?? 0)) / 100 : form.channels[c.i].dailyMl
            const bottle = bottleCapacityMl(eq, c.i)
            return (
              <Field
                key={c.i}
                label={c.name || t('Channel {{v0}}', { v0: c.i + 1 })}
                hint={
                  ml > 0
                    ? `${water ? `${t('The meter counts hand filling too. A dose under one second of the pump waits for the next water: dilute the conditioner.')} ` : ''}${t('A full {{bottle}} ml bottle lasts {{floor}} days', { bottle, floor: Math.floor(bottle / ml) })}`
                    : t('Not dosed')
                }
              >
                <div className="d-flex flex-wrap gap-2">
                  {(hasMeter || water) && (
                    <CFormSelect
                      style={{ width: 'auto' }}
                      value={form.channels[c.i].mode}
                      aria-label={t('{{name}}: when it is dosed', { name: c.name })}
                      onChange={(e) => setChannel(c.i, { mode: e.target.value })}
                    >
                      <option value="daily">{t('Once a day')}</option>
                      <option value="freshWater">{t('By the fresh water')}</option>
                    </CFormSelect>
                  )}
                  <div className="flex-grow-1" style={{ minWidth: '12rem' }}>
                    {water ? (
                      <Unit unit={t('ml per 100 L')}>
                        <Num value={form.channels[c.i].mlPer100L} onChange={(v) => setChannel(c.i, { mlPer100L: v })} label={t('{{name}} per 100 L of fresh water', { name: c.name })} step={0.1} />
                      </Unit>
                    ) : (
                      <Unit unit={t('ml a day')}>
                        <Num value={form.channels[c.i].dailyMl} onChange={(v) => setChannel(c.i, { dailyMl: v })} label={t('{{name}} daily dose', { name: c.name })} step={0.5} />
                      </Unit>
                    )}
                  </div>
                </div>
              </Field>
            )
          })}
          <Field label={t('Pause between channels')} hint={t('So that e.g. Fe and P never mix at once.')}>
            <Unit unit="s">
              <Num
                value={form.pauseSeconds}
                onChange={(v) => {
                  setSaved(false)
                  setForm({ ...form, pauseSeconds: v })
                }}
                label={t('Pause between channels')}
                step={5}
              />
            </Unit>
          </Field>
        </FormCard>
      )}

      <SaveRow busy={busy} onSave={save} saved={saved} title={t('Save the dosing')} />
    </div>
  )
}

export default DosingTab

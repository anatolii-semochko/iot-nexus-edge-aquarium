import React, { useEffect, useState } from 'react'
import { CAlert, CFormInput, CFormSelect, CFormSwitch, CFormTextarea, CInputGroup, CInputGroupText, CSpinner } from '@coreui/react'
import { api, request } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import AuthorAvatar, { authorOf } from '../../../aquarium/ui/AuthorAvatar'
import { roleRegistered } from '../../../aquarium/gauges.ts'
import { filterProblems, MAX_FILTERS, newFilter, withControlDefaults } from '../../../aquarium/controlConfig.ts'
import { withDosingDefaults } from '../../../aquarium/dosingConfig.ts'
import { DEFAULT_BIOLOGY, DEFAULT_EQUIPMENT } from '../../../aquarium/model.ts'
import { Field, FormCard, numOrNull, SaveRow, Unit } from './formParts'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Service -> Profile (AGENTS_TO_DO.md 2026-10-12; was the Aquarium and Main
// tabs): what the aquarium is and its physical make-up, in one column, by
// importance - the aquarium (name, purpose), the tank, fish and plants,
// the filters (1-5 rows), the equipment (powers, the pump's flow), the
// fresh-water filter's cartridges, the CO2 storage, the fertilizer
// bottles, the location, the responsible person. One Save.
//
// Where each value lives: the name is the Aquarium Control node's own
// name; purpose, location and the responsible person - the aquarium's
// profile (aquarium_profiles, migrations/031); the rest are the modules'
// own settings (the control process's `equipment` / `biology` /
// `filters` / `cartridge.list`, the dosing process's `channels`) - the
// same values their settings pages show. Only the groups whose devices
// are registered by the aquarium's nodes are shown (a heater switched off
// in Devices is still registered).

const PROFILE_FIELDS = ['description', 'address', 'latitude', 'longitude', 'contact_name', 'contact_phone', 'contact_email']
const BIOLOGY_FIELDS = ['plantsPercent', 'fishSmall', 'fishMedium', 'fishLarge']
const TANK_FIELDS = ['volumeL', 'surfaceLengthCm', 'surfaceWidthCm', 'waterDepthCm']
const FISH = [
  ['fishSmall', t('Small'), t('up to ~3 cm')],
  ['fishMedium', t('Medium'), t('~3-8 cm')],
  ['fishLarge', t('Large'), t('over ~8 cm')],
]
// a filter's efficiency - the user's estimate (controlConfig.ts)
const EFFICIENCY = [
  ['low', t('Low level')],
  ['middle', t('Middle level')],
  ['high', t('High level')],
]
// a filter's kind (controlConfig.ts FilterDef)
const FILTER_TYPES = [
  ['internal', t('Internal with pump')],
  ['external', t('External inline')],
]
// the equipment's electric power (W), for the energy statistics - shown with its device
const POWERS = [
  ['heaterWatts', t('Heater'), 'heater'],
  ['pumpWatts', t('Circulation pump, at 100 %'), 'circulation-pump'],
  ['aeratorWatts', t('Air compressor'), 'aeration'],
  ['uvWatts', t('UV sterilizer'), 'uv'],
]
const DESCRIPTION_HINT =
  t('What the aquarium is for and its target: grow a Dutch planted tank fast, keep a stable planted tank, raise fry, a discus tank, ...')

const toForm = (profile, live) => {
  const config = live.control?.config ?? {}
  const cfg = withControlDefaults(config)
  const eq = { ...DEFAULT_EQUIPMENT, ...(config.equipment ?? {}) }
  const channels = withDosingDefaults(live.dosing?.config ?? {}).channels
  return {
    name: live.aquarium.name,
    ...Object.fromEntries(PROFILE_FIELDS.map((f) => [f, profile[f] ?? ''])),
    ...Object.fromEntries(BIOLOGY_FIELDS.map((f) => [f, config.biology?.[f] ?? ''])),
    ...Object.fromEntries(
      [
        ...TANK_FIELDS,
        ...POWERS.map(([f]) => f),
        'pumpMaxLph',
        'dosingPumpWatts',
        'bottleMl',
        'co2StorageL',
        'co2FullBar',
        'co2MinBar',
        'co2FillKg',
        'co2BubbleMg',
      ].map((f) => [f, eq[f] ?? '']),
    ),
    co2StorageType: eq.co2StorageType,
    // the circulation loop's pump is optional equipment (2026-10-16)
    circulationPump: eq.circulationPump !== false ? 'yes' : 'no',
    filters: cfg.filters.map((f) => ({ ...f, volumeL: f.volumeL ?? '' })),
    cartridges: cfg.cartridge.list.map((c) => c.name ?? ''),
    channels: channels.map((c, i) => ({ enabled: c.enabled !== false, name: c.name ?? '', bottleMl: eq.bottlesMl?.[i] ?? '' })),
  }
}

const surfaceHint = (form) => {
  const area = (Number(form.surfaceLengthCm) * Number(form.surfaceWidthCm)) / 1e4
  return area > 0 ? t('{{toFixed}} m² of open water surface', { toFixed: area.toFixed(2) }) : t('The open water surface the water evaporates from')
}

// `live` - useAquariumLive's result (a real aquarium only).
const ProfileTab = ({ live }) => {
  const nodeId = live.aquarium.id
  const { control, dosing, snap } = live
  const [profile, setProfile] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let cancelled = false
    request(`/aquarium-profiles/${nodeId}`)
      .then((p) => {
        if (cancelled) return
        setProfile(p)
        setForm(toForm(p, live))
      })
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
    // the form loads once per aquarium - live reloads must not overwrite edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId])

  if (error && !form) return <CAlert color="danger">{error}</CAlert>
  if (!form) return <CSpinner size="sm" />

  // a group shows when its device is registered (switched off counts)
  const registered = (role) => roleRegistered(snap, role)
  const shown = {
    equipment: Boolean(control),
    cartridges: Boolean(control) && registered('fresh-water-valve'),
    co2: Boolean(control) && Boolean(snap.co2),
    nutrients: Boolean(control) && Boolean(snap.dosing) && Boolean(dosing),
  }
  const edit = (changes) => {
    setSaved(false)
    setForm({ ...form, ...changes })
  }
  const set = (field) => (e) => edit({ [field]: e.target.value })
  const setChannel = (i, changes) => edit({ channels: form.channels.map((c, j) => (j === i ? { ...c, ...changes } : c)) })
  const setFilter = (i, changes) => edit({ filters: form.filters.map((f, j) => (j === i ? { ...f, ...changes } : f)) })
  // the circulation pump as the form says (its fields follow the choice at once)
  const pumpShown = Boolean(control) && form.circulationPump === 'yes'
  // the powers of the devices the nodes register
  const powers = POWERS.filter(([, , role]) => Boolean(control) && (role === 'circulation-pump' ? pumpShown : registered(role)))

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const name = form.name.trim()
      if (!name) throw new Error('The aquarium needs a name')
      const sizes = [
        ...(shown.equipment ? TANK_FIELDS : []),
        ...powers.map(([f]) => f),
        ...(pumpShown ? ['pumpMaxLph'] : []),
        ...(shown.nutrients ? ['dosingPumpWatts', 'bottleMl'] : []),
        ...(shown.co2
          ? ['co2StorageL', 'co2FullBar', 'co2MinBar', ...(form.co2StorageType === 'liquid' ? ['co2FillKg', 'co2BubbleMg'] : [])]
          : []),
      ]
      if (sizes.some((f) => !(numOrNull(form[f]) > 0))) throw new Error('Sizes, power, flow and pressure must be positive numbers')
      if (shown.co2 && !(numOrNull(form.co2MinBar) < numOrNull(form.co2FullBar)))
        throw new Error(
          form.co2StorageType === 'liquid'
            ? 'CO2: the minimum pressure must be below the gauge maximum'
            : 'CO2: the minimum pressure must be below the working one',
        )
      const filters = form.filters.map((f) => ({
        ...f,
        name: f.name.trim(),
        volumeL: numOrNull(f.volumeL),
        optional: f.type === 'external' && f.optional,
      }))
      const problems = shown.equipment ? filterProblems(filters) : []
      if (shown.equipment && form.circulationPump === 'no' && filters.some((f) => f.type === 'external'))
        problems.push(t('an external filter needs the circulation pump'))
      if (problems.length > 0) throw new Error(`Filters: ${problems.join('; ')}`)

      if (name !== live.aquarium.name) await api.renameNode(nodeId, name)
      const savedProfile = await request(`/aquarium-profiles/${nodeId}`, {
        method: 'PUT',
        body: JSON.stringify(
          Object.fromEntries(PROFILE_FIELDS.map((f) => [f, f === 'latitude' || f === 'longitude' ? numOrNull(form[f]) : form[f].trim()])),
        ),
      })
      setProfile(savedProfile)

      if (control) {
        const config = control.config ?? {}
        const cfg = withControlDefaults(config)
        const equipment = { ...(config.equipment ?? {}) }
        sizes.forEach((f) => {
          equipment[f] = numOrNull(form[f])
        })
        if (shown.nutrients) equipment.bottlesMl = form.channels.map((c) => numOrNull(c.bottleMl))
        if (shown.co2) equipment.co2StorageType = form.co2StorageType
        equipment.circulationPump = form.circulationPump === 'yes'
        const biology = { ...(config.biology ?? {}) }
        BIOLOGY_FIELDS.forEach((f) => {
          const v = numOrNull(form[f])
          if (v === null) delete biology[f]
          else biology[f] = v
        })
        // the bio-filter's volume is its filter row now
        delete biology.biofilterL
        await api.setProcessConfig(control.id, {
          equipment,
          biology,
          ...(shown.equipment ? { filters } : {}),
          ...(shown.cartridges
            ? {
                cartridge: {
                  ...cfg.cartridge,
                  list: cfg.cartridge.list.map((c, i) => ({ ...c, name: form.cartridges[i].trim() || c.name })),
                },
              }
            : {}),
        })
      }
      if (shown.nutrients) {
        const channels = withDosingDefaults(dosing.config ?? {}).channels.map((c, i) => ({
          ...c,
          enabled: form.channels[i].enabled,
          name: form.channels[i].name.trim() || c.name,
        }))
        await api.setProcessConfig(dosing.id, { channels })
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
      <FormCard title={t('Aquarium')}>
        <Field label={t('Name')}>
          <CFormInput value={form.name} onChange={set('name')} title={t('The aquarium\'s name - also its node\'s name')} />
        </Field>
        <Field label={t('Purpose and strategy')} hint={DESCRIPTION_HINT}>
          <CFormTextarea
            rows={4}
            value={form.description}
            onChange={set('description')}
            placeholder={t('e.g. A stable Dutch planted tank, slow growth, low maintenance')}
          />
        </Field>
      </FormCard>

      {shown.equipment && (
        <FormCard title={t('Tank')} note={t('Used for the water changes, evaporation and the simulation.')}>
          <Field label={t('Water volume')}>
            <Unit unit="L">
              <CFormInput type="number" min={1} value={form.volumeL} onChange={set('volumeL')} />
            </Unit>
          </Field>
          <Field label={t('Water depth to the substrate')}>
            <Unit unit="cm">
              <CFormInput type="number" min={1} value={form.waterDepthCm} onChange={set('waterDepthCm')} />
            </Unit>
          </Field>
          <Field label={t('Evaporation surface (length x width)')} hint={surfaceHint(form)}>
            <CInputGroup>
              <CFormInput
                type="number"
                min={1}
                value={form.surfaceLengthCm}
                onChange={set('surfaceLengthCm')}
                aria-label={t('Surface length')}
              />
              <CInputGroupText>x</CInputGroupText>
              <CFormInput type="number" min={1} value={form.surfaceWidthCm} onChange={set('surfaceWidthCm')} aria-label={t('Surface width')} />
              <CInputGroupText>cm</CInputGroupText>
            </CInputGroup>
          </Field>
        </FormCard>
      )}

      {shown.equipment && (
        <FormCard
          title={t('Fish and plants')}
          note={t('Used for the statistics, analysis and the simulation. Empty fields use typical values (shown grey).')}
        >
          <Field label={t('Plants')} hint={t('0 = none, 100 = densest planted tank - estimate by eye')}>
            <Unit unit="%">
              <CFormInput
                type="number"
                min={0}
                max={100}
                value={form.plantsPercent}
                placeholder={String(DEFAULT_BIOLOGY.plantsPercent)}
                onChange={set('plantsPercent')}
              />
            </Unit>
          </Field>
          <Field label={t('Fish: small / medium / large')} hint={FISH.map(([, label, size]) => `${label.toLowerCase()} ${size}`).join(', ')}>
            <CInputGroup>
              {FISH.map(([f, label, size]) => (
                <React.Fragment key={f}>
                  <CInputGroupText title={size}>{label}</CInputGroupText>
                  <CFormInput
                    type="number"
                    min={0}
                    value={form[f]}
                    placeholder={String(DEFAULT_BIOLOGY[f])}
                    onChange={set(f)}
                    title={t('{{label}} fish, {{size}}', { label, size })}
                  />
                </React.Fragment>
              ))}
              <CInputGroupText>{t('pcs')}</CInputGroupText>
            </CInputGroup>
          </Field>
        </FormCard>
      )}

      {shown.equipment && (
        <FormCard
          title={t('Filters')}
          note={t('Internal - in the tank with its own pump (its parameters are not controlled). External inline - on the circulation loop: one permanent (the bio-filter) at most and optional ones (with a bypass) - all the optional ones are switched in and out together, as one pack (the flow has two curves: without and with the pack).')}
        >
          <Field label={t('Number of filters')}>
            <CFormSelect
              value={form.filters.length}
              onChange={(e) => {
                const n = Number(e.target.value)
                edit({
                  filters: [
                    ...form.filters,
                    ...Array.from({ length: Math.max(0, n - form.filters.length) }, () => ({ ...newFilter(), volumeL: '' })),
                  ].slice(0, n),
                })
              }}
              aria-label={t('Number of filters')}
              style={{ maxWidth: '6rem' }}
            >
              {Array.from({ length: MAX_FILTERS + 1 }, (_, i) => i).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </CFormSelect>
          </Field>
          {form.filters.map((f, i) => (
            <CInputGroup key={i}>
              <CFormSelect
                value={f.type}
                onChange={(e) => setFilter(i, { type: e.target.value })}
                aria-label={t('Filter {{v0}} kind', { v0: i + 1 })}
                style={{ maxWidth: '11.5rem' }}
              >
                {FILTER_TYPES.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </CFormSelect>
              <CFormInput
                value={f.name}
                placeholder={f.type === 'internal' ? t('Internal filter') : f.optional ? t('Optional filter') : t('Bio-filter')}
                onChange={(e) => setFilter(i, { name: e.target.value })}
                aria-label={t('Filter {{v0}} name', { v0: i + 1 })}
              />
              <CFormInput
                type="number"
                min={0}
                step="any"
                value={f.volumeL}
                placeholder={f.type === 'external' && !f.optional ? String(DEFAULT_BIOLOGY.biofilterL) : ''}
                onChange={(e) => setFilter(i, { volumeL: e.target.value })}
                aria-label={t('Filter {{v0}} media volume', { v0: i + 1 })}
                title={t('Media volume - may stay empty (the bio-filter\'s is used by the simulation)')}
                style={{ maxWidth: '6.5rem' }}
              />
              <CInputGroupText>L</CInputGroupText>
              <CFormSelect
                value={f.efficiency}
                onChange={(e) => setFilter(i, { efficiency: e.target.value })}
                aria-label={t('Filter {{v0}} efficiency', { v0: i + 1 })}
                title={t('Efficiency - your estimate')}
                style={{ maxWidth: '9.5rem' }}
              >
                {EFFICIENCY.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </CFormSelect>
              <CFormSelect
                value={f.type === 'external' && f.optional ? 'optional' : 'permanent'}
                disabled={f.type !== 'external'}
                onChange={(e) => setFilter(i, { optional: e.target.value === 'optional' })}
                aria-label={t('Filter {{v0}} permanent or optional', { v0: i + 1 })}
                title={
                  f.type === 'external'
                    ? t('Optional - may be bypassed; all the optional filters are switched together (Service -> Devices, Calibration)')
                    : t('An internal filter runs with its own pump')
                }
                style={{ maxWidth: '8.5rem' }}
              >
                <option value="permanent">{t('Permanent')}</option>
                <option value="optional">{t('Optional')}</option>
              </CFormSelect>
            </CInputGroup>
          ))}
        </FormCard>
      )}

      {shown.equipment && (
        <FormCard title={t('Equipment')} note={t('Electric power for the heating model and the energy statistics; the pump\'s rated flow.')}>
          <Field
            label={t('Circulation pump')}
            hint={t('The pump of the circulation loop (an external filter, a flow-through heater). None - the pump and its flow meter are not used, the aquarium runs without the loop.')}
          >
            <CFormSelect value={form.circulationPump} onChange={set('circulationPump')} aria-label={t('Circulation pump')}>
              <option value="yes">{t('Installed')}</option>
              <option value="no">{t('None')}</option>
            </CFormSelect>
          </Field>
          {powers.map(([f, label]) => (
            <Field key={f} label={label}>
              <Unit unit="W">
                <CFormInput type="number" min={1} value={form[f]} onChange={set(f)} aria-label={t('{{label}} power', { label })} />
              </Unit>
            </Field>
          ))}
          {pumpShown && (
            <Field
              label={t('Circulation pump, rated max flow')}
              hint={t('The datasheet value - real pumps give less. The flow scale and the flow control use it (the calibrated curve\'s maximum later).')}
            >
              <Unit unit="l/h">
                <CFormInput type="number" min={1} value={form.pumpMaxLph} onChange={set('pumpMaxLph')} />
              </Unit>
            </Field>
          )}
          {shown.nutrients && (
            <Field label={t('Fertilizer pump')} hint={t('One pump while it doses.')}>
              <Unit unit="W">
                <CFormInput type="number" min={0.1} step="any" value={form.dosingPumpWatts} onChange={set('dosingPumpWatts')} />
              </Unit>
            </Field>
          )}
        </FormCard>
      )}

      {shown.cartridges && (
        <FormCard
          title={t('Fresh-water filter')}
          note={t('The cartridges in the order the water passes them. Their resource is entered when one is replaced.')}
        >
          {form.cartridges.map((name, i) => (
            <Field key={i} label={t('Cartridge {{v0}}', { v0: i + 1 })}>
              <CFormInput
                value={name}
                onChange={(e) => edit({ cartridges: form.cartridges.map((c, j) => (j === i ? e.target.value : c)) })}
                aria-label={t('Cartridge {{v0}} name', { v0: i + 1 })}
              />
            </Field>
          ))}
        </FormCard>
      )}

      {shown.co2 && (
        <FormCard title="CO2" note={t('The storage - for the days-left estimate and the consumption statistics.')}>
          <Field
            label={t('Storage')}
            hint={
              form.co2StorageType === 'liquid'
                ? t('A liquid high-pressure cylinder: its pressure stays at the vapour pressure (~57 bar at 20 C) until nearly empty - what is left is counted from the bubbles.')
                : t('Gas cylinders up to ~30 bar: the pressure falls with what is left - the days left come from its trend.')
            }
          >
            <CFormSelect value={form.co2StorageType} onChange={set('co2StorageType')} aria-label={t('CO2 storage')}>
              <option value="gas">{t('Gas, up to 30 bar')}</option>
              <option value="liquid">{t('Liquid, high pressure (demo)')}</option>
            </CFormSelect>
          </Field>
          <Field label={t('Cylinder volume')}>
            <Unit unit="L">
              <CFormInput type="number" min={0.1} step="any" value={form.co2StorageL} onChange={set('co2StorageL')} />
            </Unit>
          </Field>
          {form.co2StorageType === 'liquid' && (
            <>
              <Field label={t('CO2 in a full cylinder')} hint={t('The fill by weight - as on the cylinder\'s label.')}>
                <Unit unit="kg">
                  <CFormInput type="number" min={0.1} step="any" value={form.co2FillKg} onChange={set('co2FillKg')} />
                </Unit>
              </Field>
              <Field label={t('CO2 per bubble')} hint={t('What one counted bubble takes from the cylinder - the \'left\' estimate counts with it.')}>
                <Unit unit="mg">
                  <CFormInput type="number" min={0.01} step="any" value={form.co2BubbleMg} onChange={set('co2BubbleMg')} />
                </Unit>
              </Field>
            </>
          )}
          <Field
            label={form.co2StorageType === 'liquid' ? t('Gauge maximum') : t('Working pressure (full cylinder)')}
            hint={
              form.co2StorageType === 'liquid'
                ? t('The top of the Cylinder scale - above the vapour pressure of a warm room (~72 bar at 30 C).')
                : undefined
            }
          >
            <Unit unit="bar">
              <CFormInput type="number" min={1} step="any" value={form.co2FullBar} onChange={set('co2FullBar')} />
            </Unit>
          </Field>
          <Field label={t('Minimum working pressure (empty)')} hint={t('The lowest pressure that still pushes bubbles - 0 % of the storage.')}>
            <Unit unit="bar">
              <CFormInput type="number" min={0.1} step="any" value={form.co2MinBar} onChange={set('co2MinBar')} />
            </Unit>
          </Field>
        </FormCard>
      )}

      {shown.nutrients && (
        <FormCard title={t('Nutrients')} note={t('The fertilizer channels: which are in use, their names and bottle volumes.')}>
          <Field label={t('Typical bottle')} hint={t('A channel without its own volume uses it.')}>
            <Unit unit="ml">
              <CFormInput type="number" min={1} value={form.bottleMl} onChange={set('bottleMl')} />
            </Unit>
          </Field>
          {form.channels.map((c, i) => (
            <div key={i} className="d-flex align-items-center gap-3">
              <CFormSwitch
                checked={c.enabled}
                onChange={(e) => setChannel(i, { enabled: e.target.checked })}
                title={t('Channel {{v0}} in use', { v0: i + 1 })}
                aria-label={t('Channel {{v0}} in use', { v0: i + 1 })}
              />
              <CInputGroup>
                <CInputGroupText style={{ width: '3.5rem' }}>{t('Ch')} {i + 1}</CInputGroupText>
                <CFormInput
                  value={c.name}
                  placeholder={t('Ch {{v0}}', { v0: i + 1 })}
                  onChange={(e) => setChannel(i, { name: e.target.value })}
                  aria-label={t('Channel {{v0}} name', { v0: i + 1 })}
                />
                <CFormInput
                  type="number"
                  min={1}
                  value={c.bottleMl}
                  placeholder={String(form.bottleMl || DEFAULT_EQUIPMENT.bottleMl)}
                  onChange={(e) => setChannel(i, { bottleMl: e.target.value })}
                  aria-label={t('Channel {{v0}} bottle volume', { v0: i + 1 })}
                  style={{ maxWidth: '8rem' }}
                />
                <CInputGroupText>ml</CInputGroupText>
              </CInputGroup>
            </div>
          ))}
        </FormCard>
      )}

      <FormCard title={t('Location')}>
        <Field label={t('Address')}>
          <CFormInput value={form.address} onChange={set('address')} placeholder={t('Street, city, room')} />
        </Field>
        <Field label={t('Coordinates (latitude, longitude)')}>
          <CInputGroup>
            <CFormInput
              type="number"
              step="any"
              min={-90}
              max={90}
              value={form.latitude}
              onChange={set('latitude')}
              placeholder="50.4501"
              aria-label={t('Latitude')}
            />
            <CFormInput
              type="number"
              step="any"
              min={-180}
              max={180}
              value={form.longitude}
              onChange={set('longitude')}
              placeholder="30.5234"
              aria-label={t('Longitude')}
            />
          </CInputGroup>
        </Field>
      </FormCard>

      <FormCard title={t('Responsible person')}>
        <Field label={t('Name')}>
          <CFormInput value={form.contact_name} onChange={set('contact_name')} />
        </Field>
        <Field label={t('Phone')}>
          <CFormInput type="tel" value={form.contact_phone} onChange={set('contact_phone')} placeholder="+380 ..." />
        </Field>
        <Field label={t('Email')}>
          <CFormInput type="email" value={form.contact_email} onChange={set('contact_email')} />
        </Field>
      </FormCard>

      <SaveRow busy={busy} onSave={save} saved={saved} title={t('Save the aquarium\'s profile')}>
        {profile?.updated_by && (
          <span className="small text-body-secondary d-inline-flex align-items-center gap-2">
            {t('Last changed')} <AuthorAvatar user={authorOf(profile)} /> {formatSmartDateTime(profile.updated_at)}
          </span>
        )}
      </SaveRow>
    </div>
  )
}

export default ProfileTab

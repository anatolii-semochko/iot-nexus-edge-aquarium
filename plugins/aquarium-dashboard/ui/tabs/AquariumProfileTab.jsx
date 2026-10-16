import React, { useEffect, useState } from 'react'
import { CAlert, CButton, CCard, CCardBody, CCol, CFormInput, CFormLabel, CFormTextarea, CInputGroup, CInputGroupText, CRow, CSpinner } from '@coreui/react'
import { api, request } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import AuthorAvatar, { authorOf } from '../../../aquarium/ui/AuthorAvatar'
import { DEFAULT_BIOLOGY, DEFAULT_EQUIPMENT } from '../../../aquarium/model.ts'

// Config -> Aquarium (AGENTS_TO_DO.md 2026-10-11): what the aquarium is.
// Its name is the Aquarium Control node's own name (renamed through the
// core); purpose / strategy, location and the responsible person are the
// aquarium's profile (aquarium_profiles, migrations/031); the tank's
// size (volume, evaporation surface, water depth) and its fish and
// plants are the control process's Equipment / Biology settings - the
// same values its settings show, so both places always agree (empty
// Biology = simulation defaults).

const PROFILE_FIELDS = ['description', 'address', 'latitude', 'longitude', 'contact_name', 'contact_phone', 'contact_email']
const BIOLOGY_FIELDS = ['plantsPercent', 'fishSmall', 'fishMedium', 'fishLarge']
const FISH = [
  ['fishSmall', 'Small', 'up to ~3 cm'],
  ['fishMedium', 'Medium', '~3-8 cm'],
  ['fishLarge', 'Large', 'over ~8 cm'],
]
const TANK_FIELDS = ['volumeL', 'surfaceLengthCm', 'surfaceWidthCm', 'waterDepthCm']
const DESCRIPTION_HINT =
  'What the aquarium is for and its target: grow a Dutch planted tank fast, keep a stable planted tank, raise fry, a discus tank, ...'

const toForm = (profile, name, config) => ({
  name,
  ...Object.fromEntries(PROFILE_FIELDS.map((f) => [f, profile[f] ?? ''])),
  ...Object.fromEntries(BIOLOGY_FIELDS.map((f) => [f, config?.biology?.[f] ?? ''])),
  ...Object.fromEntries(TANK_FIELDS.map((f) => [f, config?.equipment?.[f] ?? DEFAULT_EQUIPMENT[f]])),
})
const numOrNull = (text) => (text === '' || text === null ? null : Number(text))

const Field = ({ label, children, hint }) => (
  <div>
    <CFormLabel className="small fw-semibold mb-1">{label}</CFormLabel>
    {children}
    {hint && <div className="form-text">{hint}</div>}
  </div>
)

// A group of the form - a borderless card like the Devices tab's; its
// fields stacked with one even gap.
const FormCard = ({ title, note, children }) => (
  <CCard className="border-0 shadow-sm">
    <CCardBody className="p-3 d-flex flex-column gap-3">
      <div>
        <h3 className="mb-0">{title}</h3>
        {note && <div className="form-text mt-1">{note}</div>}
      </div>
      {children}
    </CCardBody>
  </CCard>
)

const Unit = ({ unit, children }) => (
  <CInputGroup>
    {children}
    <CInputGroupText>{unit}</CInputGroupText>
  </CInputGroup>
)
const surfaceHint = (form) => {
  const area = (Number(form.surfaceLengthCm) * Number(form.surfaceWidthCm)) / 1e4
  return area > 0 ? `${area.toFixed(2)} m² of open water surface` : 'The open water surface the water evaporates from'
}

// `live` - useAquariumLive's result (a real aquarium only).
const AquariumProfileTab = ({ live }) => {
  const nodeId = live.aquarium.id
  const [profile, setProfile] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [savedAt, setSavedAt] = useState(null)

  useEffect(() => {
    let cancelled = false
    request(`/aquarium-profiles/${nodeId}`)
      .then((p) => {
        if (cancelled) return
        setProfile(p)
        setForm(toForm(p, live.aquarium.name, live.control?.config))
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
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value })

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const name = form.name.trim()
      if (!name) throw new Error('The aquarium needs a name')
      if (TANK_FIELDS.some((f) => !(numOrNull(form[f]) > 0))) throw new Error('Volume, surface and depth must be positive numbers')
      if (name !== live.aquarium.name) await api.renameNode(nodeId, name)
      const saved = await request(`/aquarium-profiles/${nodeId}`, {
        method: 'PUT',
        body: JSON.stringify(
          Object.fromEntries(PROFILE_FIELDS.map((f) => [f, f === 'latitude' || f === 'longitude' ? numOrNull(form[f]) : form[f].trim()])),
        ),
      })
      setProfile(saved)
      if (live.control) {
        const biology = { ...(live.control.config?.biology ?? {}) }
        BIOLOGY_FIELDS.forEach((f) => {
          const v = numOrNull(form[f])
          if (v === null) delete biology[f]
          else biology[f] = v
        })
        const equipment = { ...(live.control.config?.equipment ?? {}) }
        TANK_FIELDS.forEach((f) => {
          equipment[f] = numOrNull(form[f])
        })
        await api.setProcessConfig(live.control.id, { biology, equipment })
      }
      setSavedAt(new Date())
      live.refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CRow className="g-3">
        <CCol lg={6} className="d-flex flex-column gap-3">
          <FormCard title="Aquarium">
            <Field label="Name">
              <CFormInput value={form.name} onChange={set('name')} title="The aquarium's name - also its node's name" />
            </Field>
            <Field label="Purpose and strategy" hint={DESCRIPTION_HINT}>
              <CFormTextarea rows={5} value={form.description} onChange={set('description')} placeholder="e.g. A stable Dutch planted tank, slow growth, low maintenance" />
            </Field>
          </FormCard>
          <FormCard title="Tank" note="Used for the water changes, evaporation and the simulation.">
            <CRow className="g-3">
              <CCol sm={6}>
                <Field label="Water volume">
                  <Unit unit="L">
                    <CFormInput type="number" min={1} value={form.volumeL} onChange={set('volumeL')} />
                  </Unit>
                </Field>
              </CCol>
              <CCol sm={6}>
                <Field label="Water depth to the substrate">
                  <Unit unit="cm">
                    <CFormInput type="number" min={1} value={form.waterDepthCm} onChange={set('waterDepthCm')} />
                  </Unit>
                </Field>
              </CCol>
            </CRow>
            <Field label="Evaporation surface (length x width)" hint={surfaceHint(form)}>
              <CInputGroup>
                <CFormInput type="number" min={1} value={form.surfaceLengthCm} onChange={set('surfaceLengthCm')} aria-label="Surface length" />
                <CInputGroupText>x</CInputGroupText>
                <CFormInput type="number" min={1} value={form.surfaceWidthCm} onChange={set('surfaceWidthCm')} aria-label="Surface width" />
                <CInputGroupText>cm</CInputGroupText>
              </CInputGroup>
            </Field>
          </FormCard>
          <FormCard title="Fish and plants" note="Used for the statistics, analysis and the simulation. Empty fields use typical values (shown grey).">
            <Field label="Plants" hint="0 = none, 100 = densest planted tank - estimate by eye">
              <Unit unit="%">
                <CFormInput type="number" min={0} max={100} value={form.plantsPercent} placeholder={String(DEFAULT_BIOLOGY.plantsPercent)} onChange={set('plantsPercent')} />
              </Unit>
            </Field>
            <Field label="Fish: small / medium / large" hint={FISH.map(([, label, size]) => `${label.toLowerCase()} ${size}`).join(', ')}>
              <CInputGroup>
                {FISH.map(([f, label, size]) => (
                  <React.Fragment key={f}>
                    <CInputGroupText title={size}>{label}</CInputGroupText>
                    <CFormInput type="number" min={0} value={form[f]} placeholder={String(DEFAULT_BIOLOGY[f])} onChange={set(f)} title={`${label} fish, ${size}`} />
                  </React.Fragment>
                ))}
                <CInputGroupText>pcs</CInputGroupText>
              </CInputGroup>
            </Field>
          </FormCard>
        </CCol>
        <CCol lg={6} className="d-flex flex-column gap-3">
          <FormCard title="Location">
            <Field label="Address">
              <CFormInput value={form.address} onChange={set('address')} placeholder="Street, city, room" />
            </Field>
            <CRow className="g-3">
              <CCol sm={6}>
                <Field label="Latitude">
                  <CFormInput type="number" step="any" min={-90} max={90} value={form.latitude} onChange={set('latitude')} placeholder="50.4501" />
                </Field>
              </CCol>
              <CCol sm={6}>
                <Field label="Longitude">
                  <CFormInput type="number" step="any" min={-180} max={180} value={form.longitude} onChange={set('longitude')} placeholder="30.5234" />
                </Field>
              </CCol>
            </CRow>
          </FormCard>
          <FormCard title="Responsible person">
            <Field label="Name">
              <CFormInput value={form.contact_name} onChange={set('contact_name')} />
            </Field>
            <CRow className="g-3">
              <CCol sm={6}>
                <Field label="Phone">
                  <CFormInput type="tel" value={form.contact_phone} onChange={set('contact_phone')} placeholder="+380 ..." />
                </Field>
              </CCol>
              <CCol sm={6}>
                <Field label="Email">
                  <CFormInput type="email" value={form.contact_email} onChange={set('contact_email')} />
                </Field>
              </CCol>
            </CRow>
          </FormCard>
        </CCol>
      </CRow>
      <div className="d-flex align-items-center gap-3 mt-3">
        <CButton color="primary" disabled={busy} onClick={save} title="Save the aquarium's name, profile, tank, fish and plants">
          {busy ? <CSpinner size="sm" /> : 'Save'}
        </CButton>
        {savedAt && <span className="small text-success">Saved</span>}
        {profile?.updated_by && (
          <span className="small text-body-secondary d-inline-flex align-items-center gap-2">
            Last changed <AuthorAvatar user={authorOf(profile)} /> {formatSmartDateTime(profile.updated_at)}
          </span>
        )}
      </div>
    </div>
  )
}

export default AquariumProfileTab

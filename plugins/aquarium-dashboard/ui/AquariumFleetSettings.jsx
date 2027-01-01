import React, { useEffect, useState } from 'react'
import { CAlert, CButton, CFormCheck, CFormInput, CFormSelect, CSpinner } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import {
  cilArrowBottom,
  cilArrowTop,
  cilCloud,
  cilLanguage,
  cilPlus,
  cilTrash,
} from '@coreui/icons'
import { api, request } from 'src/api/client'
import { useCan } from 'src/access'
import TitlesInput from 'src/components/TitlesInput'
import { localized } from 'src/views/dashboard/pageTitle'
import { DEFAULT_VALUES, PARK_VALUES, VALUE_NAMES } from './fleetModel'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The park component's settings (fleetModel.js) - in Service -> Config -> Dashboard and behind the component's own gear:
// which aquariums are connected to it, their groups, what it shows; a new remote system is connected here too: its name
// makes its Remote System process and key. Who sees which aquarium is not set here - by the roles (Users).

const PARTS = [
  ['scenes', t('Aquarium pictures')],
  ['forecasts', t('Going to be a problem')],
  ['works', t('What to do')],
]
const SEARCH_FROM = 8

const Section = ({ title, hint, children }) => (
  <section className="mb-4">
    <div className="fw-semibold">{title}</div>
    {hint && <div className="small text-body-secondary mb-2">{hint}</div>}
    {children}
  </section>
)

// A new remote system: its process, then the key for it - shown once.
const NewRemote = ({ onAdded }) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [place, setPlace] = useState('')
  const [token, setToken] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const add = async () => {
    setBusy(true)
    setError(null)
    try {
      const groups = await api.listProcessGroups()
      const groupId = (groups.find((g) => g.name === 'System') ?? groups[0]).id
      const p = await api.createProcess({
        name: name.trim(),
        groupId,
        type: 'permanent',
        kind: 'remote-system',
        config: place.trim() ? { place: place.trim() } : {},
      })
      onAdded(`${p.id}/*`)
      setToken((await request(`/fleet/systems/${p.id}/key`, { method: 'POST' })).token)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const close = () => {
    setOpen(false)
    setToken(null)
    setName('')
    setPlace('')
  }
  if (!open)
    return (
      <CButton size="sm" color="primary" variant="outline" className="mt-2" onClick={() => setOpen(true)}>
        <CIcon icon={cilPlus} size="sm" className="me-1 align-middle" />
        {t('Connect a remote system')}
      </CButton>
    )
  return (
    <div className="border rounded p-3 mt-2">
      {error && <CAlert color="danger">{error}</CAlert>}
      {token ? (
        <>
          <div className="fw-semibold">{t('Enter this in the .env of the remote system')}</div>
          <pre className="my-2 p-2 bg-body-tertiary rounded small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {`LINK_URL=${window.location.origin}/api/link/v1/report\nLINK_TOKEN=${token}\nLINK_USER=`}
          </pre>
          <div className="small text-body-secondary">
            {t('Copy the key now, it is not shown again. LINK_USER - the account there whose rights the changes from here use; empty - you only look.')}
          </div>
          <CButton size="sm" color="primary" className="mt-2" onClick={close}>
            {t('Done')}
          </CButton>
        </>
      ) : (
        <div className="d-flex flex-wrap gap-2">
          <CFormInput size="sm" style={{ flex: '1 1 12rem' }} placeholder={t('Its name')} aria-label={t('Its name')} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <CFormInput size="sm" style={{ flex: '1 1 12rem' }} placeholder={t('Place')} aria-label={t('Place')} value={place} maxLength={120} onChange={(e) => setPlace(e.target.value)} />
          <CButton size="sm" color="primary" disabled={busy || !name.trim()} onClick={add}>
            {t('Make the key')}
          </CButton>
          <CButton size="sm" color="secondary" variant="ghost" onClick={close}>
            {t('Cancel')}
          </CButton>
        </div>
      )}
    </div>
  )
}

const AquariumFleetSettings = ({ params, onChange }) => {
  const can = useCan()
  const [fleet, setFleet] = useState(null)
  const [error, setError] = useState(null)
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  // the group whose name in the languages is open
  const [languagesOf, setLanguagesOf] = useState(null)
  useEffect(() => {
    request('/fleet/aquarium')
      .then(setFleet)
      .catch((err) => setError(err.message))
  }, [reload])
  if (!fleet) return error ? <CAlert color="danger">{error}</CAlert> : <CSpinner size="sm" />

  const available = [
    ...fleet.objects.map((o) => ({ ref: o.ref, name: o.name, place: o.place, remote: o.remote, all: o.remote ? `${o.processId}/*` : null })),
    ...fleet.waiting.map((s) => ({ ref: `${s.processId}/*`, name: s.name, place: s.place, remote: true, waits: true })),
  ]
  const groups = params.groups ?? []
  // nothing chosen yet - all of them
  const chosen = params.aquariums ?? available.map((a) => ({ ref: a.ref, group: null }))
  const entryOf = (a) => chosen.find((c) => c.ref === a.ref || (a.all && c.ref === a.all))
  const set = (changes) => onChange({ ...params, ...changes })
  // "all of a system" is spelled out before one of its aquariums is changed alone
  const spelled = () =>
    chosen.flatMap((c) => {
      const own = available.filter((a) => a.all && a.all === c.ref)
      return own.length > 0 ? own.map((a) => ({ ref: a.ref, group: c.group ?? null })) : [c]
    })
  const toggle = (a) => {
    const all = spelled()
    set({ aquariums: entryOf(a) ? all.filter((c) => c.ref !== a.ref) : [...all, { ref: a.ref, group: null }] })
  }
  const setGroup = (a, group) => set({ aquariums: spelled().map((c) => (c.ref === a.ref ? { ...c, group } : c)) })
  const values = params.values ?? DEFAULT_VALUES
  const hide = params.hide ?? []
  const flip = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
  const changeGroup = (id, changes) =>
    set({ groups: groups.map((x) => (x.id === id ? { ...x, ...changes } : x)) })
  const moveGroup = (i, by) => {
    const next = [...groups]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    set({ groups: next })
  }
  const shown = available.filter((a) => `${a.name} ${a.place ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <div>
      <Section title={t('Groups')} hint={t('Buildings, clients, rooms - as you look after them. Without groups it is one list.')}>
        {groups.map((g, i) => (
          <div key={g.id} className="mb-1" style={{ maxWidth: '26rem' }}>
            <div className="d-flex gap-1">
              <CFormInput
                size="sm"
                value={g.name}
                maxLength={60}
                aria-label={t("The group's name")}
                onChange={(e) => changeGroup(g.id, { name: e.target.value })}
              />
              <CButton
                size="sm"
                color="secondary"
                variant="ghost"
                active={languagesOf === g.id}
                title={t('Title in the languages')}
                aria-label={t('Title in the languages')}
                aria-expanded={languagesOf === g.id}
                onClick={() => setLanguagesOf(languagesOf === g.id ? null : g.id)}
              >
                <CIcon icon={cilLanguage} size="sm" />
              </CButton>
              <CButton
                size="sm"
                color="secondary"
                variant="ghost"
                disabled={i === 0}
                title={t('Up')}
                aria-label={t('Up')}
                onClick={() => moveGroup(i, -1)}
              >
                <CIcon icon={cilArrowTop} size="sm" />
              </CButton>
              <CButton
                size="sm"
                color="secondary"
                variant="ghost"
                disabled={i === groups.length - 1}
                title={t('Down')}
                aria-label={t('Down')}
                onClick={() => moveGroup(i, 1)}
              >
                <CIcon icon={cilArrowBottom} size="sm" />
              </CButton>
              <CButton
                size="sm"
                color="danger"
                variant="ghost"
                title={t('Delete the group - its aquariums stay')}
                aria-label={t('Delete the group - its aquariums stay')}
                onClick={() =>
                  set({
                    groups: groups.filter((x) => x.id !== g.id),
                    aquariums: chosen.map((c) => (c.group === g.id ? { ...c, group: null } : c)),
                  })
                }
              >
                <CIcon icon={cilTrash} size="sm" />
              </CButton>
            </div>
            {languagesOf === g.id && (
              <div className="py-2 ps-3">
                <TitlesInput
                  value={g.titles}
                  base={g.name}
                  onChange={(titles) => changeGroup(g.id, { titles })}
                />
              </div>
            )}
          </div>
        ))}
        <CButton size="sm" color="primary" variant="outline" onClick={() => set({ groups: [...groups, { id: `g${Date.now().toString(36)}`, name: t('New group') }] })}>
          <CIcon icon={cilPlus} size="sm" className="me-1 align-middle" />
          {t('Add a group')}
        </CButton>
      </Section>

      <Section title={t('Connected aquariums')} hint={t('This system\'s and the remote ones. Everyone sees only those their role allows (Users).')}>
        {available.length > SEARCH_FROM && (
          <CFormInput size="sm" type="search" className="mb-2" style={{ maxWidth: '16rem' }} placeholder={t('Search')} aria-label={t('Search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        )}
        <div className="border rounded px-3" style={{ maxHeight: '22rem', overflowY: 'auto' }}>
          {shown.map((a, i) => {
            const entry = entryOf(a)
            return (
              <div key={a.ref} className={`d-flex align-items-center gap-2 py-2${i ? ' border-top' : ''}`}>
                <CFormCheck
                  id={`park-${a.ref}`}
                  className="flex-grow-1 mb-0"
                  checked={Boolean(entry)}
                  onChange={() => toggle(a)}
                  label={
                    <>
                      <span className="fw-semibold">{a.name}</span>
                      {a.remote && <CIcon icon={cilCloud} size="sm" className="ms-2 text-body-secondary" title={t('Remote')} />}
                      <span className="small text-body-secondary ms-2">{[a.place, a.waits && t('Waits for its first report')].filter(Boolean).join(' · ')}</span>
                    </>
                  }
                />
                {entry && groups.length > 0 && (
                  <CFormSelect size="sm" style={{ width: '11rem', flex: 'none' }} value={entry.group ?? ''} aria-label={t('Group of {{name}}', { name: a.name })} onChange={(e) => setGroup(a, e.target.value || null)}>
                    <option value="">{t('No group')}</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {localized(g.titles, g.name)}
                      </option>
                    ))}
                  </CFormSelect>
                )}
              </div>
            )
          })}
        </div>
        {can('processes.manage') && (
          <NewRemote
            onAdded={(ref) => {
              set({ aquariums: [...chosen, { ref, group: null }] })
              setReload((n) => n + 1)
            }}
          />
        )}
      </Section>

      <Section title={t('Shows')}>
        <div className="d-flex flex-wrap gap-3 mb-2">
          {PARTS.map(([key, label]) => (
            <CFormCheck key={key} id={`park-part-${key}`} label={label} checked={!hide.includes(key)} onChange={() => set({ hide: flip(hide, key) })} />
          ))}
        </div>
        <div className="d-flex flex-wrap gap-3">
          {PARK_VALUES.map((key) => (
            <CFormCheck
              key={key}
              id={`park-value-${key}`}
              label={VALUE_NAMES[key]}
              checked={values.includes(key)}
              onChange={() => set({ values: PARK_VALUES.filter((k) => flip(values, key).includes(k)) })}
            />
          ))}
        </div>
      </Section>
    </div>
  )
}

export default AquariumFleetSettings

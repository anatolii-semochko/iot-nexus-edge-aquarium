import React, { useEffect, useMemo, useState } from 'react'
import { CAlert, CButton, CFormInput, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilBeaker, cilBellExclamation, cilChartLine, cilCloud, cilMediaPlay, cilSettings } from '@coreui/icons'
import { remoteProcessId, request } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import { useCanOpen } from 'src/access'
import { HelpText, helpFor } from 'src/components/help/Help'
import ViewTabs, { useSavedTab } from 'src/components/ViewTabs'
import { LiveDashboard, useDashboardPrefs } from './AquariumDashboard'
import AquariumFleetSettings from './AquariumFleetSettings'
import AquariumInfoPanel, { SCENE_RATIO } from './AquariumInfoPanel'
import { dueLabel } from './ControlPanel'
import DashboardModal from './DashboardModal'
import { localized } from 'src/views/dashboard/pageTitle'
import { DEFAULT_VALUES, VALUE_NAMES, connected, grouped, nextTest, todo } from './fleetModel'
import FleetTodo, { Who, parts } from './FleetTodo'
import MaintenancePopup from './MaintenancePopup'
import { aquariumLive, useAquariumLive } from './useAquariumLive'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The aquarium park (AGENTS_TO_DO.md 2026-12-31): a component for the place under a level's cards - the control of the
// aquariums connected to it (fleetModel.js; its settings - AquariumFleetSettings.jsx), this system's and the remote ones
// alike (core GET /fleet/aquarium - only those the viewer's role allows). A row - an aquarium: its scene with the gauges and
// the equipment (small), its state, its values, what is wrong or next; its buttons open the aquarium's own popups - control,
// settings, history -, its picture and its name the whole dashboard. Beside: what to do in all of them (FleetTodo.jsx).

const RELOAD_MS = 10_000
// the search appears when the rows don't fit one look
const MANY = 6

const STATES = {
  error: { label: t('Problem'), color: 'danger', rank: 0 },
  offline: { label: t('No connection'), color: 'secondary', rank: 1 },
  warning: { label: t('Attention'), color: 'warning', rank: 2 },
  ok: { label: t('All right'), color: 'success', rank: 3 },
}
// the tabs: all of them, then by state
const TABS = ['all', 'ok', 'warning', 'offline', 'error']
const stateOf = (o) => (o.online ? o.state : 'offline')

// a text of the interface (core link/types.ts LinkText); a message's own words come in English when it has no template
const words = (x) => (x?.i18n ? t(x.i18n.template, { ...x.i18n.params, ...(typeof x.i18n.params?.name === 'string' ? { name: t(x.i18n.params.name) } : {}), ...(x.i18n.ns ? { ns: [x.i18n.ns, 'core'] } : {}), defaultValue: x.text }) : (x?.text ?? ''))

// a remote aquarium as the dashboard's data
const liveOf = (o, refresh) => {
  if (!o.data) return null
  const own = o.data.processes.map((p) => ({ ...p, id: remoteProcessId(o.processId, p.id), messages: [] }))
  const control = own.find((p) => p.kind === 'aquarium-control')
  const node = o.data.nodes.find((n) => n.id === control?.node_id)
  if (!node) return null
  const remote = { systemId: o.processId, online: o.online, seenAt: o.seenAt, url: o.url, changes: o.changes, refresh }
  return { ...aquariumLive(node, o.data.nodes, own), aquariums: [node], error: null, refresh, remote }
}

// the scene's data - a local aquarium's as of the last report (RELOAD_MS), a remote one's as it sent them
const sceneOf = (o) => {
  const control = o.data?.processes.find((p) => p.kind === 'aquarium-control')
  const node = o.data?.nodes.find((n) => n.id === control?.node_id)
  return node ? aquariumLive(node, o.data.nodes, o.data.processes).elements : null
}

const CSS = `
.aq-park { container-type: inline-size; }
.aq-park-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; align-items: start; }
.aq-park-body.has-side { grid-template-columns: minmax(0, 1fr) minmax(20rem, 25rem); }
.aq-park-box { border: 1px solid var(--cui-border-color); border-radius: 0.75rem; background: var(--cui-card-bg, var(--cui-body-bg)); overflow: hidden; }
.aq-park-box.is-padded { padding: 0.9rem 1rem; }
.aq-park-group { display: flex; align-items: center; gap: 0.6rem; padding: 0.55rem 1rem; background: var(--cui-tertiary-bg); font-weight: 600; }
.aq-park-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "name actions" "values values" "note note"; gap: 0.35rem 1rem; align-items: center; align-content: center; padding: 0.5rem 1rem; border-top: 1px solid var(--cui-border-color-translucent); border-inline-start: 4px solid var(--aq-state); }
.aq-park-row.has-scene { grid-template-columns: min(var(--dc-card-width, 18rem), var(--dc-card-height, 11.5rem) * var(--aq-scene-ratio), 45cqw) minmax(0, 1fr) auto; grid-template-areas: "scene name actions" "scene values values" "scene note note"; }
.aq-park-box > .aq-park-row:first-child { border-top: 0; }
.aq-park-scene { grid-area: scene; display: block; width: 100%; padding: 0; border: 0; background: none; }
.aq-park-scene > * { pointer-events: none; }
.aq-park-row.is-offline .aq-park-scene { filter: grayscale(1); opacity: 0.55; }
.aq-park-name { grid-area: name; padding: 0; border: 0; background: none; color: inherit; text-align: start; min-width: 0; }
.aq-park-name:hover b { color: var(--cui-primary); }
.aq-park-values { grid-area: values; display: grid; grid-template-columns: repeat(var(--aq-values), minmax(0, 1fr)); gap: 0.25rem; max-width: calc(var(--aq-values) * 8rem); }
.aq-park-value { font-size: 1.1rem; white-space: nowrap; }
.aq-park-none { color: var(--cui-secondary-color); opacity: 0.45; }
.aq-park-tested { font-size: 0.75rem; }
.aq-park-note { grid-area: note; }
.aq-park-actions { grid-area: actions; display: flex; gap: 0.35rem; }
.aq-park-actions .btn { width: 2.4rem; height: 2.4rem; padding: 0; }
.aq-fleet-dot { width: 0.7rem; height: 0.7rem; border-radius: 50%; flex: none; }
@container (max-width: 900px) { .aq-park-body.has-side { grid-template-columns: minmax(0, 1fr); } .aq-todo { order: -1; } }
@container (max-width: 560px) {
  .aq-park .view-tabs-word { display: none; }
  .aq-park-row.has-scene { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "scene scene" "name actions" "values values" "note note"; }
  .aq-park-actions .btn { width: 2.1rem; height: 2.1rem; }
}
`

const ZONE_TEXT = { warning: 'text-warning', error: 'text-danger' }

// what comes next: a work or the manual tests, whichever is sooner
const nextOf = (o) => {
  const work = o.tasks[0]
  const test = nextTest(o)
  if (test && !o.tasks.some((w) => w.id === 'tests') && test.days < (work?.days ?? Infinity)) return { text: t('Water test: {{list}}', { list: test.tests.join(', ') }), days: test.days }
  return work ? { text: words(work.title), days: work.days } : null
}

const Note = ({ o }) => {
  const next = nextOf(o)
  const waiting = o.changes.filter((c) => c.status === 'waiting' || c.status === 'sent').length
  return (
    <div className="aq-park-note small text-truncate">
      {stateOf(o) !== 'ok' && <span className={`badge text-bg-${STATES[stateOf(o)].color} me-2`}>{STATES[stateOf(o)].label}</span>}
      {!o.online && <span className="text-body-secondary">{t('last data {{time}}', { time: formatSmartDateTime(o.seenAt) })}</span>}
      {o.online && o.issues.length > 0 && (
        <span className={o.issues[0].type === 'error' ? 'text-danger' : 'text-warning'}>
          {words(o.issues[0])}
          {o.issues.length > 1 && ` +${o.issues.length - 1}`}
        </span>
      )}
      {o.online && o.issues.length === 0 && (
        <span className="text-body-secondary">
          {next ? `${t('Next: {{work}}', { work: next.text })} · ${dueLabel(next.days)}` : t('Nothing to do')}
        </span>
      )}
      {waiting > 0 && <span className="text-info ms-2">{t('Changes on their way: {{n}}', { n: waiting })}</span>}
    </div>
  )
}

const testAge = (at) => {
  const days = Math.floor((Date.now() - Date.parse(at)) / 86_400_000)
  return days < 1 ? t('today') : t('{{n}} d', { n: days })
}

// One value: a probe's - live; with no probe - the last manual test's, with its day; with neither - its place, pale, as
// the picture shows what an aquarium doesn't have.
const Value = ({ name, v, online }) => {
  if (!v)
    return (
      <div className="aq-park-none" title={t('{{name}}: no probe and no test yet', { name })}>
        <div className="small lh-sm">{name}</div>
        <div className="aq-park-value">-</div>
      </div>
    )
  return (
    <div style={{ minWidth: 0 }} title={v.testedAt ? t('By hand, no probe: a water test, {{time}}', { time: formatSmartDateTime(v.testedAt) }) : undefined}>
      <div className="small text-body-secondary lh-sm text-truncate">
        {v.label}
        {v.testedAt && (
          <span className="aq-park-tested">
            <CIcon icon={cilBeaker} size="sm" className="ms-1" /> {testAge(v.testedAt)}
          </span>
        )}
      </div>
      <div className={`aq-park-value ${v.testedAt ? 'fw-normal' : 'fw-semibold'} ${online ? (ZONE_TEXT[v.zone] ?? '') : 'text-body-secondary'}`}>
        {v.value === null ? '-' : v.value.toFixed(v.decimals)}
        {v.unit && <span className="small fw-normal text-body-secondary"> {v.unit}</span>}
      </div>
    </div>
  )
}

// redrawn only with new data
const Scene = React.memo(({ elements }) => <AquariumInfoPanel elements={elements} storageKey="aquarium.fleet" />)

// `first` - the list's first one: the help's dots on it alone
const Row = ({ o, first, scene, values, onOpen }) => {
  const state = STATES[stateOf(o)]
  const actions = o.data
    ? [
        { key: 'control', icon: cilMediaPlay, label: t('Control') },
        { key: 'settings', icon: cilSettings, label: t('Settings') },
        ...(o.remote ? [] : [{ key: 'history', icon: cilChartLine, label: t('History') }]),
      ]
    : []
  return (
    <div className={`aq-park-row is-${stateOf(o)}${scene ? ' has-scene' : ''}`} style={{ '--aq-state': `var(--cui-${state.color})`, '--aq-values': values.length || 1, '--aq-scene-ratio': SCENE_RATIO }}>
      {scene && (
        <button type="button" className="aq-park-scene" onClick={() => onOpen('all')} title={t('{{name}} - open', { name: o.name })} aria-label={t('{{name}} - open', { name: o.name })}>
          <Scene elements={scene} />
        </button>
      )}
      <button type="button" className="aq-park-name" {...helpFor('park.row', first)} onClick={() => onOpen('all')} title={t('{{name}} - open', { name: o.name })}>
        <div className="d-flex align-items-center gap-2">
          <b className="text-truncate">{o.name}</b>
          {o.remote && (
            <span className="flex-shrink-0" title={t('Remote - its own system reports over the internet')} {...helpFor('park.remote')}>
              <CIcon icon={cilCloud} size="sm" className="text-body-secondary" />
            </span>
          )}
        </div>
        <div className="small text-body-secondary text-truncate">{[o.place, o.detail].filter(Boolean).join(' · ')}</div>
      </button>
      <div className="aq-park-values" {...helpFor('park.values', first)}>
        {values.map((key) => (
          <Value key={key} name={VALUE_NAMES[key]} v={o.values.find((x) => x.key === key)} online={o.online} />
        ))}
      </div>
      <Note o={o} />
      <div className="aq-park-actions">
        {actions.map((a) => (
          <CButton key={a.key} color="secondary" variant="outline" title={`${o.name} - ${a.label}`} aria-label={`${o.name} - ${a.label}`} onClick={() => onOpen(a.key)}>
            <CIcon icon={a.icon} />
          </CButton>
        ))}
      </div>
    </div>
  )
}

// A problem opened from What to do: what is wrong, and the guide's explanation of it - why and what to do - when it has one
// (docs/guide/modules/aquarium/messages.md by the message's code).
const ProblemPopup = ({ x, o, onTake, onOpen, onClose }) => {
  const [title, todoNow] = x ? parts(words(x.title)) : [t('The problem is over'), '']
  return (
    <CModal visible onClose={onClose} alignment="center" scrollable>
      <CModalHeader>
        <CModalTitle as="h5">{title}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        <div className="mb-3 text-body-secondary">
          {[o.name, o.place].filter(Boolean).join(' · ')}
          {x?.since && ` · ${t('since {{time}}', { time: formatSmartDateTime(x.since) })}`}
        </div>
        {x && <HelpText topic={`message:${x.item.code}`} none={todoNow} />}
      </CModalBody>
      <CModalFooter className="justify-content-between">
        <CButton color="secondary" variant="outline" onClick={onOpen}>
          {t('Open the aquarium')}
        </CButton>
        {x && <Who x={x} size={null} onTake={onTake} />}
      </CModalFooter>
    </CModal>
  )
}

// What is opened of an aquarium: `view` - "all" (its dashboard in the full window), "control" / "settings" (its Service
// popup's tab), "history", or "work" (`item`). A local one's data come live, as on its own dashboard.
const POPUPS = { control: 'service', settings: 'service', history: 'history' }
const Opened = ({ o, live, view, item, onClose }) => {
  const [stored, setPrefs] = useDashboardPrefs()
  const [tab, setTab] = useState(view)
  if (live?.loading) return null
  if (view === 'work') return live?.aquarium ? <MaintenancePopup visible item={item} live={live} elements={live.elements} onClose={onClose} /> : null
  if (view !== 'all') {
    if (!live?.aquarium) return null
    // opened at the button's tab, not at the one used last on the aquarium's own dashboard
    const prefs = POPUPS[view] === 'service' ? { ...stored, serviceTab: tab } : stored
    const change = (changes) => (POPUPS[view] === 'service' && changes.serviceTab ? setTab(changes.serviceTab) : setPrefs(changes))
    return <LiveDashboard live={live} fixed popup={POPUPS[view]} onPopupClose={onClose} prefs={prefs} setPrefs={change} />
  }
  return (
    <DashboardModal visible onClose={onClose} title={[o.name, o.place].filter(Boolean).join(' - ')} help={live ? 'aquarium' : null}>
      {live ? (
        <LiveDashboard live={live} fixed prefs={stored} setPrefs={setPrefs} />
      ) : (
        // a system that reports its values only
        <div className="d-flex flex-wrap gap-4">
          {o.values.map((v) => (
            <div key={v.key}>
              <div className="small text-body-secondary">{v.label}</div>
              <div className="fs-4 fw-semibold">{v.value === null ? '-' : `${v.value.toFixed(v.decimals)} ${v.unit}`}</div>
            </div>
          ))}
        </div>
      )}
    </DashboardModal>
  )
}
const LocalOpened = ({ nodeId, ...rest }) => <Opened live={useAquariumLive(nodeId)} {...rest} />

const nodeIdOf = (o) => o.data?.processes.find((p) => p.id === o.processId)?.node_id

// `params` - its settings (fleetModel.js); `onParams` - saves them (given to who may change the Dashboard).
const AquariumFleet = ({ params: given = {}, onParams, title }) => {
  const notifications = useCanOpen('/notifications')
  const [saved, setSaved] = useState(null)
  const params = saved ?? given
  const [draft, setDraft] = useState(null)
  const [fleet, setFleet] = useState(null)
  const [error, setError] = useState(null)
  const [reload, setReload] = useState(0)
  const [tab, setTab] = useSavedTab('rasbora.aquariumPark', TABS)
  const [search, setSearch] = useState('')
  const [opened, setOpened] = useState(null) // {ref, view, item?}
  const refresh = () => setReload((n) => n + 1)

  useEffect(() => {
    let cancelled = false
    request('/fleet/aquarium')
      .then((f) => !cancelled && (setFleet(f), setError(null)))
      .catch((err) => !cancelled && setError(err.message))
    const timer = setTimeout(refresh, RELOAD_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [reload])
  const scenes = useMemo(() => new Map((fleet?.objects ?? []).map((o) => [o.ref, sceneOf(o)])), [fleet])
  if (!fleet) return error ? <CAlert color="danger">{error}</CAlert> : <CSpinner size="sm" />

  const objects = connected(fleet.objects, params)
  const query = search.trim().toLowerCase()
  const found = objects.filter((o) => !query || `${o.name} ${o.place ?? ''}`.toLowerCase().includes(query))
  const inTab = (key) => found.filter((o) => key === 'all' || stateOf(o) === key)
  const inView = inTab(tab)
  const groups = grouped([...inView].sort((a, b) => STATES[stateOf(a)].rank - STATES[stateOf(b)].rank), params.groups)
  const values = params.values ?? DEFAULT_VALUES
  const hide = params.hide ?? []
  const side = !hide.includes('works')

  // a work goes with the problems it is about; a problem alone - the same mark as on the Notifications page
  const take = (x, on) =>
    (x.kind === 'work'
      ? request(`/fleet/objects/${x.o.processId}/tasks`, {
          method: 'POST',
          body: JSON.stringify({ objectKey: x.o.objectKey, taskId: x.id, take: on, title: x.title, days: x.days, problems: x.problems }),
        })
      : Promise.all(x.problems.map((id) => request(`/notify/problems/${id}/take`, { method: 'POST', body: JSON.stringify({ take: on }) })))
    )
      .catch((err) => setError(err.message))
      .then(refresh)
  const current = opened && objects.find((o) => o.ref === opened.ref)
  const close = () => setOpened(null)
  const save = () =>
    onParams(draft)
      .then(() => {
        setSaved(draft)
        setDraft(null)
        refresh()
      })
      .catch((err) => setError(err.message))

  return (
    <div className="aq-park">
      <style>{CSS}</style>
      {error && <CAlert color="danger">{error}</CAlert>}
      <ViewTabs
        help="park.states"
        title={title}
        hint={t('The aquariums you look after, near and remote: their state, control and settings, the works in order and the problems seen in advance')}
        tabs={TABS.map((key) => ({
          key,
          label: STATES[key]?.label ?? t('All'),
          mark: STATES[key] && <span className={`aq-fleet-dot bg-${STATES[key].color}`} />,
          count: inTab(key).length,
        }))}
        tab={tab}
        onChange={setTab}
      >
        {objects.length > MANY && (
          <CFormInput size="sm" type="search" style={{ width: '12rem' }} placeholder={t('Search')} aria-label={t('Search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        )}
        {notifications && (
          <a className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center" href="#/notifications" title={t('Notifications: who is told of a problem, where and when')} aria-label={t('Notifications')}>
            <CIcon icon={cilBellExclamation} size="sm" />
          </a>
        )}
        {onParams && (
          <CButton size="sm" color="secondary" variant="outline" className="d-inline-flex align-items-center gap-1 text-nowrap" title={t('Set up the park')} onClick={() => setDraft(params)}>
            <CIcon icon={cilSettings} size="sm" />
            <span className="view-tabs-word">{t('Set up')}</span>
          </CButton>
        )}
      </ViewTabs>

      {objects.length === 0 ? (
        <CAlert color="info">{fleet.objects.length === 0 ? <HelpText topic="park.start" /> : t('No aquarium is connected here yet.')}</CAlert>
      ) : (
        <div className={`aq-park-body${side ? ' has-side' : ''}`}>
          <div className="aq-park-box">
            {groups.map((g) => (
              <React.Fragment key={g.id ?? 'none'}>
                {(g.name || groups.length > 1) && (
                  <div className="aq-park-group">
                    {g.id ? localized(g.titles, g.name) : t('No group')}
                    <span className="small fw-normal text-body-secondary">{g.items.length}</span>
                  </div>
                )}
                {g.items.map((o) => (
                  <Row key={o.ref} o={o} first={o === groups[0].items[0]} scene={hide.includes('scenes') ? null : scenes.get(o.ref)} values={values} onOpen={(view) => setOpened({ ref: o.ref, view })} />
                ))}
              </React.Fragment>
            ))}
            {inView.length === 0 && <div className="p-3 text-body-secondary">{t('Nothing found')}</div>}
          </div>
          {side && (
            <FleetTodo
              objects={found}
              forecasts={!hide.includes('forecasts')}
              words={words}
              onOpen={(x) => setOpened({ ref: x.o.ref, view: { work: 'work', problem: 'problem' }[x.kind] ?? 'all', item: x.kind === 'problem' ? x.key : x.id })}
              onTake={take}
            />
          )}
        </div>
      )}

      {current && opened.view === 'problem' && (
        <ProblemPopup x={todo([current]).find((x) => x.key === opened.item)} o={current} onTake={take} onOpen={() => setOpened({ ref: opened.ref, view: 'all' })} onClose={close} />
      )}
      {current && opened.view !== 'problem' &&
        (current.remote ? (
          <Opened key={`${opened.ref}:${opened.view}`} o={current} live={liveOf(current, refresh)} view={opened.view} item={opened.item} onClose={close} />
        ) : (
          <LocalOpened key={`${opened.ref}:${opened.view}`} o={current} nodeId={nodeIdOf(current)} view={opened.view} item={opened.item} onClose={close} />
        ))}
      {draft && (
        <CModal visible onClose={() => setDraft(null)} alignment="center" size="lg" scrollable>
          <CModalHeader>
            <CModalTitle>{t('Set up the park')}</CModalTitle>
          </CModalHeader>
          <CModalBody>
            <AquariumFleetSettings params={draft} onChange={setDraft} />
          </CModalBody>
          <CModalFooter>
            <CButton color="secondary" variant="ghost" onClick={() => setDraft(null)}>
              {t('Cancel')}
            </CButton>
            <CButton color="primary" onClick={save}>
              {t('Save')}
            </CButton>
          </CModalFooter>
        </CModal>
      )}
    </div>
  )
}

export default AquariumFleet

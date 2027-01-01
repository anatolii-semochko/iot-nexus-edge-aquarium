import React, { useState } from 'react'
import { CButton, CFormSelect } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilChartLine, cilWarning, cilTask } from '@coreui/icons'
import { formatSmartDateTime } from 'src/utils/format'
import { useMe } from 'src/access'
import { helpFor } from 'src/components/help/Help'
import ViewTabs, { useSavedTab } from 'src/components/ViewTabs'
import { usePersistedState } from 'src/hooks/usePersistedState'
import { dueLabel } from './ControlPanel'
import { LEVELS, todo } from './fleetModel'
import { packageT } from 'src/i18n'
const t = packageT('aquarium-dashboard')

// What to do in the park (the user, 2027-01-01: a to-do list by how critical it is, and the tasks on me): the problems, the
// works and what is going to be a problem in one list (fleetModel.js todo). Tabs - everything / on me / nobody's; the order -
// the most pressing first, or by aquarium (a visit: all there is to do at one). What is over a month away waits behind a
// button; on the "on me" tab everything is seen. Above the aquariums (a phone) - only the first SHORT until opened.

const SHORT = 5
const WHO = ['all', 'mine', 'free']
const ORDERS = ['urgent', 'aquarium']
const LEVEL = {
  urgent: { label: t('Urgent'), color: 'danger' },
  soon: { label: t('Soon'), color: 'warning' },
  planned: { label: t('Within a month'), color: 'secondary' },
  later: { label: t('Later'), color: 'secondary' },
}
const KIND = {
  problem: { icon: cilWarning, label: t('A problem now') },
  work: { icon: cilTask, label: t('A work') },
  forecast: { icon: cilChartLine, label: t('Going to be a problem') },
}
const colorOf = (x) => (x.bad === 'error' ? 'danger' : x.level === 'urgent' || x.level === 'soon' ? 'warning' : 'secondary')

export const TODO_CSS = `
.aq-todo-head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.6rem; }
.aq-todo .view-tabs-box { margin-bottom: 0.25rem !important; }
.aq-todo-group { display: flex; align-items: center; gap: 0.5rem; padding-top: 0.9rem; padding-bottom: 0.3rem; font-weight: 600; }
.aq-todo-item { display: grid; grid-template-columns: 2rem minmax(0, 1fr) auto; gap: 0.15rem 0.7rem; align-items: start; padding: 0.6rem 0; border-top: 1px solid var(--cui-border-color-translucent); }
.aq-todo-icon { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; color: var(--aq-todo); background: color-mix(in srgb, var(--aq-todo) 16%, transparent); }
.aq-todo-text { padding: 0; border: 0; background: none; color: inherit; text-align: start; min-width: 0; }
.aq-todo-text:hover .aq-todo-title { color: var(--cui-primary); }
.aq-todo-title { font-weight: 600; line-height: 1.25; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.aq-todo-side { display: flex; flex-direction: column; align-items: flex-end; gap: 0.3rem; max-width: 7rem; }
.aq-todo-more { display: none; }
@container (max-width: 900px) {
  .aq-todo.is-short .is-rest { display: none !important; }
  .aq-todo-more { display: block; }
}
.aq-todo-time { font-weight: 700; white-space: nowrap; }
`

export const Who = ({ x, size = 'sm', onTake }) => {
  const me = useMe()?.id
  const tight = size === 'sm' ? 'py-0 ' : ''
  const can = x.o.can.control && (x.kind === 'work' || (x.kind === 'problem' && x.problems.length > 0))
  if (x.taken?.userId === me && me != null)
    return (
      <CButton size={size} color="primary" className={`${tight}text-nowrap`} disabled={!can} onClick={() => onTake(x, false)} title={t('Give it back to the list')}>
        {t('On me')}
      </CButton>
    )
  if (x.taken)
    return (
      <span className="small text-body-secondary text-end" title={t('Taken {{time}}', { time: formatSmartDateTime(x.taken.at) })}>
        {x.taken.by}
      </span>
    )
  return can ? (
    <CButton size={size} color="primary" variant="outline" className={`${tight}text-nowrap`} onClick={() => onTake(x, true)} title={t('I do it - the others see who took it')}>
      {t('Take')}
    </CButton>
  ) : null
}

// a message says what is wrong and, after the last " - ", what to do about it
export const parts = (text) => {
  const at = text.lastIndexOf(' - ')
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 3, at + 4).toUpperCase() + text.slice(at + 4)]
}

const Item = ({ x, rest, words, named, onOpen, onTake }) => {
  const color = colorOf(x)
  const [title, advice] = x.kind === 'problem' ? parts(words(x.title)) : [words(x.title), '']
  const detail = x.detail ? words(x.detail) : x.since ? t('since {{time}}', { time: formatSmartDateTime(x.since) }) : ''
  const time = x.kind === 'problem' && x.bad === 'error' ? 0 : x.days
  return (
    <div className={`aq-todo-item${rest ? ' is-rest' : ''}`} style={{ '--aq-todo': `var(--cui-${color})` }}>
      <span className="aq-todo-icon" title={KIND[x.kind].label}>
        <CIcon icon={KIND[x.kind].icon} />
      </span>
      <button type="button" className="aq-todo-text" onClick={() => onOpen(x)} title={t('{{title}} - open', { title: words(x.title) })}>
        <div className="aq-todo-title">{title}</div>
        {advice && <div className="lh-sm">{advice}</div>}
        {named && (
          <div className="small text-truncate" title={[x.o.name, x.o.place].filter(Boolean).join(' · ')}>
            {x.o.name}
            {x.o.place && <span className="text-body-secondary"> · {x.o.place}</span>}
          </div>
        )}
        {detail && <div className="small text-body-secondary">{detail}</div>}
      </button>
      <div className="aq-todo-side">
        {time !== null && <span className={`aq-todo-time ${color === 'secondary' ? 'text-body-secondary' : `text-${color}`}`}>{dueLabel(time)}</span>}
        <Who x={x} onTake={onTake} />
      </div>
    </div>
  )
}

const byAquarium = (items) => {
  // the sorted list's first one of an aquarium places it
  const groups = new Map()
  for (const x of items) groups.set(x.o.ref, [...(groups.get(x.o.ref) ?? []), x])
  return [...groups].map(([key, list]) => ({ key, label: list[0].o.name, note: list[0].o.place, items: list }))
}
const byLevel = (items) => LEVELS.map((key) => ({ key, label: LEVEL[key].label, color: LEVEL[key].color, items: items.filter((x) => x.level === key) })).filter((g) => g.items.length > 0)

// `objects` - the aquariums; `words(text)` - a text in the interface's language; `onOpen(x)`, `onTake(x, take)`.
const FleetTodo = ({ objects, forecasts, words, onOpen, onTake }) => {
  const me = useMe()?.id
  const [who, setWho] = useSavedTab('rasbora.aquariumPark.todo', WHO)
  const [{ order }, setOrder] = usePersistedState('rasbora.aquariumPark.todoOrder', { order: ORDERS[0] })
  const [far, setFar] = useState(false)
  const [open, setOpen] = useState(false)
  const all = todo(objects, { forecasts })
  const of = {
    all,
    mine: all.filter((x) => x.taken && x.taken.userId === me),
    // a forecast is nobody's to take
    free: all.filter((x) => !x.taken && x.kind !== 'forecast'),
  }
  const near = (list) => list.filter((x) => x.level !== 'later')
  const shown = far || who === 'mine' ? of[who] : near(of[who])
  const hidden = of[who].length - near(of[who]).length
  const groups = order === 'aquarium' ? byAquarium(shown) : byLevel(shown)
  // how many rows stand before each group
  const before = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.items.length, 0))
  const long = who !== 'mine' && shown.length > SHORT
  return (
    <div className={`aq-park-box is-padded aq-todo${long && !open ? ' is-short' : ''}`} {...helpFor('park.todo')}>
      <style>{TODO_CSS}</style>
      <div className="aq-todo-head">
        <span className="fs-5 fw-semibold text-nowrap">{t('What to do')}</span>
        <CFormSelect size="sm" style={{ width: 'auto', minWidth: 0 }} value={order} aria-label={t('Order')} title={t('Order')} onChange={(e) => setOrder({ order: e.target.value })}>
          <option value="urgent">{t('Urgent first')}</option>
          <option value="aquarium">{t('By aquarium')}</option>
        </CFormSelect>
      </div>
      <ViewTabs
        tabs={[
          { key: 'all', label: t('Everything'), count: near(of.all).length },
          { key: 'mine', label: t('On me'), count: of.mine.length },
          { key: 'free', label: t("Nobody's"), count: near(of.free).length, hint: t('What nobody has taken yet') },
        ]}
        tab={who}
        onChange={setWho}
      />
      {shown.length === 0 && <div className="text-body-secondary pt-3">{who === 'mine' ? t('Nothing is on you. Take a task - it appears here.') : t('Nothing to do')}</div>}
      {groups.map((g, i) => (
        <div key={g.key} className={before[i] >= SHORT ? 'is-rest' : ''}>
          <div className="aq-todo-group">
            {g.color && <span className={`aq-fleet-dot bg-${g.color}`} />}
            <span>{g.label}</span>
            {g.note && <span className="small fw-normal text-body-secondary text-truncate">{g.note}</span>}
            <span className="small fw-normal text-body-secondary">{g.items.length}</span>
          </div>
          {g.items.map((x, n) => (
            <Item key={x.key} x={x} rest={before[i] + n >= SHORT} words={words} named={order !== 'aquarium'} onOpen={onOpen} onTake={onTake} />
          ))}
        </div>
      ))}
      {who !== 'mine' && hidden > 0 && (
        <CButton size="sm" color="secondary" variant="outline" className="w-100 mt-3 is-rest" onClick={() => setFar(!far)}>
          {far ? t('Hide what is over a month away') : t('{{n}} more, over a month away', { n: hidden })}
        </CButton>
      )}
      {long && (
        <CButton size="sm" color="primary" variant="outline" className="aq-todo-more w-100 mt-3" onClick={() => setOpen(!open)}>
          {open ? t('Show less') : t('Show all {{n}}', { n: shown.length })}
        </CButton>
      )}
    </div>
  )
}

export default FleetTodo

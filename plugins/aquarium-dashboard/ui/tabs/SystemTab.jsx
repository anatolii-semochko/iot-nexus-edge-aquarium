import React, { useEffect, useState } from 'react'
import {
  CBadge,
  CAlert,
  CButton,
  CFormInput,
  CFormSwitch,
  CInputGroup,
  CInputGroupText,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { api } from 'src/api/client'
import { roleRegistered } from '../../../aquarium/gauges.ts'
import { DEFAULT_CO2_CONFIG, withCo2Defaults } from '../../../aquarium/co2Config.ts'
import { DEFAULT_CONTROL_CONFIG, withControlDefaults } from '../../../aquarium/controlConfig.ts'
import { DEFAULT_DOSING_CONFIG, withDosingDefaults } from '../../../aquarium/dosingConfig.ts'
import { limitsOf, patchFor, readPath, SAFETY_ADVANCED, SAFETY_RULES } from '../../../aquarium/safety.ts'
import SubTabs, { activeSubTab } from 'src/components/SubTabs'
import { LockIcon } from '../serviceIcons'
import { servicesView } from '../serviceModel'
import { AdvancedTabIcon, ParentsTabIcon, SafetyTabIcon } from '../subTabIcons'
import { Field, FormCard, numOrNull, SaveRow, Unit } from './formParts'
import ParentsPane from './ParentsPane'
import { useConfigEdits } from './useConfigEdits'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Service -> System (AGENTS_TO_DO.md 2026-10-12): the safety rules as a
// matrix - rows: measured conditions (with their threshold), columns: the
// aquarium's services, a cell: what the condition does to the service
// (Stop / Force on / Error). Switchable cells and thresholds are the
// processes' own settings (safety.ts binds each one), so this edits the
// real behaviour; locked cells are built in. Sub-tabs (2026-10-14/15):
// Safety - the matrix; Parents - which services each one needs (saved at
// once, ParentsPane; was in Settings); Advanced - tuning values that were
// constants. Only conditions measured by registered devices, only the
// services the aquarium has. One Save for Safety and Advanced. The
// rules' message levels - Settings -> Messages.

const ACTION_LABELS = { stop: t('Stop'), force: t('Force on'), error: t('Error') }
const ACTION_COLORS = { stop: 'var(--cui-danger)', force: 'var(--cui-success)', error: 'var(--cui-danger)' }

const DEFAULTS = { control: DEFAULT_CONTROL_CONFIG, co2: DEFAULT_CO2_CONFIG, dosing: DEFAULT_DOSING_CONFIG }

const configsOf = (live) => ({
  control: withControlDefaults(live.control?.config ?? {}),
  co2: withCo2Defaults(live.co2?.config ?? {}),
  dosing: withDosingDefaults(live.dosing?.config ?? {}),
})

// A built-in cell: its action with a lock.
const FixedCell = ({ action }) => (
  <span
    className="d-inline-flex align-items-center gap-1 small fw-semibold"
    style={{ color: ACTION_COLORS[action] }}
    title={t('Built in - always on')}
  >
    <span style={{ width: '0.9rem', height: '0.9rem' }}>
      <LockIcon />
    </span>
    {ACTION_LABELS[action]}
  </span>
)

// A threshold field (module level - one declared inside the tab would
// remount on every render and lose the focus while typing).
// A value outside its field's limits (the config rules the server checks by).
const outOf = ({ min, max }, value) => value != null && ((min !== undefined && value < min) || (max !== undefined && value > max))

const ThresholdInput = ({ value, onChange, unit, step, limits, label, disabled }) => (
  <CInputGroup size="sm" className="flex-nowrap" style={{ width: '11.5rem' }}>
    {label && <CInputGroupText>{label}</CInputGroupText>}
    <CFormInput
      type="number"
      step={step ?? 'any'}
      min={limits.min}
      max={limits.max}
      invalid={outOf(limits, value)}
      value={value ?? ''}
      onChange={(e) => onChange(numOrNull(e.target.value))}
      disabled={disabled}
      aria-label={label}
    />
    <CInputGroupText>{unit}</CInputGroupText>
  </CInputGroup>
)

// `live` - useAquariumLive's result (a real aquarium only).
const SystemTab = ({ live }) => {
  const [draft, setDraft] = useState(() => configsOf(live))
  const [touched, setTouched] = useState({}) // owner -> Set of top-level sections
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [tab, setTab] = useState('safety')
  const edits = useConfigEdits(live)
  // loaded once per aquarium - live reloads must not overwrite edits
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setDraft(configsOf(live)), [live.aquarium.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!live.control) return <CAlert color="info">{t('This aquarium has no control process.')}</CAlert>
  const snap = live.snap
  const registered = (role) => roleRegistered(snap, role)
  const processOf = { control: live.control, co2: live.co2, dosing: live.dosing }
  // the services a safety rule acts on (not e.g. the light)
  const services = servicesView(live).filter(
    (s) => (s.installed || s.deviceOff) && SAFETY_RULES.some((r) => r.cells.some((c) => c.service === s.id)),
  )
  // the rules' and the settings' words in the viewer's language (safety.ts keeps them in English)
  const rules = SAFETY_RULES.filter((r) => registered(r.role) && r.cells.some((c) => services.some((s) => s.id === c.service))).map(
    (r) => ({ ...r, name: t(r.name), hint: t(r.hint), threshold: r.threshold && { ...r.threshold, unit: t(r.threshold.unit) } }),
  )
  // the rules in force now - the processes' own verdicts (safety.ts
  // evaluateSafety, published in their metrics.safety)
  const inForce = new Set(Object.values(processOf).flatMap((p) => p?.metrics?.safety?.active ?? []))
  const advanced = SAFETY_ADVANCED.filter(
    (a) => (!a.role || registered(a.role)) && (!a.module || snap[a.module]) && processOf[a.bind.owner],
  ).map((a) => ({ ...a, label: t(a.label), hint: t(a.hint), unit: t(a.unit) }))

  const set = (bind, value) => {
    setSaved(false)
    setDraft({ ...draft, [bind.owner]: { ...draft[bind.owner], ...patchFor(draft[bind.owner], bind.path, value) } })
    setTouched({ ...touched, [bind.owner]: new Set([...(touched[bind.owner] ?? []), bind.path[0]]) })
  }
  // every rule and tuning value shown back to its default - saved with Save
  const setDefaults = () => {
    const binds = [...rules.flatMap((r) => [r.threshold?.bind, ...r.cells.map((c) => c.bind)]), ...advanced.map((a) => a.bind)].filter(
      (b) => b && processOf[b.owner],
    )
    const next = { ...draft }
    const sections = { ...touched }
    binds.forEach((b) => {
      next[b.owner] = { ...next[b.owner], ...patchFor(next[b.owner], b.path, readPath(DEFAULTS[b.owner], b.path)) }
      sections[b.owner] = new Set([...(sections[b.owner] ?? []), b.path[0]])
    })
    setSaved(false)
    setDraft(next)
    setTouched(sections)
  }
  const value = (bind) => readPath(draft[bind.owner], bind.path)

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      // every threshold / tuning value needs a number - the processes compare with it
      const numbers = [...rules.map((r) => r.threshold?.bind), ...advanced.map((a) => a.bind)].filter(Boolean)
      if (numbers.some((b) => processOf[b.owner] && !Number.isFinite(value(b))))
        throw new Error('Every threshold and tuning value needs a number')
      for (const [owner, sections] of Object.entries(touched)) {
        await api.setProcessConfig(
          processOf[owner].id,
          Object.fromEntries([...sections].map((section) => [section, draft[owner][section]])),
        )
      }
      setTouched({})
      setSaved(true)
      live.refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const tabs = [
    { key: 'safety', label: t('Safety'), icon: <SafetyTabIcon /> },
    { key: 'parents', label: t('Parents'), icon: <ParentsTabIcon /> },
    ...(advanced.length > 0 ? [{ key: 'advanced', label: t('Advanced'), icon: <AdvancedTabIcon /> }] : []),
  ]
  const active = activeSubTab(tabs, tab)
  // the parents' view shows its edits at once (before the reload)
  const parentsLive = { ...live, control: { ...live.control, config: edits.config('control') } }

  // the pieces of a rule - the table's (a wide screen) and the cards' (a phone)
  const ruleName = (r) => (
    <>
      <div className="fw-semibold">
        {r.name}
        {inForce.has(r.id) && (
          <CBadge color="danger" className="ms-2 align-middle" title={t('Its condition holds now')}>
            {t('In force')}
          </CBadge>
        )}
      </div>
      <div className="small text-body-secondary lh-sm">{r.hint}</div>
    </>
  )
  const ruleThreshold = (r) =>
    r.threshold ? (
      <ThresholdInput
        {...r.threshold}
        limits={limitsOf(r.threshold.bind)}
        value={value(r.threshold.bind)}
        onChange={(n) => set(r.threshold.bind, n)}
        disabled={!processOf[r.threshold.bind.owner]}
      />
    ) : null
  const ruleCell = (r, s, cell) =>
    !cell ? (
      <span className="text-body-tertiary">-</span>
    ) : cell.fixed ? (
      <FixedCell action={cell.action} />
    ) : (
      <div className="d-inline-flex align-items-center gap-1">
        <CFormSwitch
          checked={Boolean(value(cell.bind))}
          disabled={!processOf[cell.bind.owner]}
          onChange={(e) => set(cell.bind, e.target.checked)}
          title={`${r.name}: ${ACTION_LABELS[cell.action]} ${s.name}`}
          aria-label={`${r.name}: ${ACTION_LABELS[cell.action]} ${s.name}`}
        />
        <span
          className="small fw-semibold"
          style={{ color: value(cell.bind) ? ACTION_COLORS[cell.action] : 'var(--cui-secondary-color)' }}
        >
          {ACTION_LABELS[cell.action]}
        </span>
      </div>
    )

  return (
    <div className="d-flex flex-column gap-3">
      <SubTabs tabs={tabs} tab={active} onChange={setTab} size="md" />
      {error && <CAlert color="danger">{error}</CAlert>}
      {edits.error && <CAlert color="danger">{edits.error}</CAlert>}
      {active === 'parents' && <ParentsPane services={servicesView(parentsLive)} edits={edits} />}
      {active === 'safety' && (
        <FormCard
          title={t('Safety rules')}
          note={t('What a measured condition does to each service, whatever its schedule or AUTO. Switch a rule off only for an equipment that doesn\'t need it (e.g. an immersion heater and no flow).')}
        >
          <div className="d-none d-md-block">
            <CTable responsive borderless className="align-middle mb-0">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell className="small" style={{ minWidth: '15rem' }}>
                  {t('Condition')}
                </CTableHeaderCell>
                  <CTableHeaderCell className="small" style={{ width: '12rem' }}>
                    {t('Threshold')}
                  </CTableHeaderCell>
                  {services.map((s) => (
                    <CTableHeaderCell key={s.id} className="small text-center" style={{ width: '6.5rem' }}>
                      {s.name}
                    </CTableHeaderCell>
                  ))}
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {rules.map((r) => (
                  <CTableRow key={r.id} className="border-top">
                    <CTableDataCell title={r.hint}>
                      {ruleName(r)}
                    </CTableDataCell>
                    <CTableDataCell>
                      {ruleThreshold(r) ?? <span className="small text-body-secondary">-</span>}
                    </CTableDataCell>
                    {services.map((s) => {
                      const cell = r.cells.find((c) => c.service === s.id)
                      return (
                        <CTableDataCell key={s.id} className="text-center">
                          {ruleCell(r, s, cell)}
                        </CTableDataCell>
                      )
                    })}
                  </CTableRow>
                ))}
              </CTableBody>
            </CTable>
          </div>
          {/* a phone: a card per condition - the services it acts on listed under it (the grid is 8 columns wide) */}
          <div className="d-md-none">
            {rules.map((r) => (
              <div key={r.id} className="border-top py-2">
                <div title={r.hint}>{ruleName(r)}</div>
                {r.threshold && (
                  <div className="d-flex align-items-center gap-2 mt-2">
                    <span className="small text-body-secondary">{t('Threshold')}</span>
                    {ruleThreshold(r)}
                  </div>
                )}
                <div className="d-grid align-items-center gap-1 mt-2" style={{ gridTemplateColumns: '1fr auto' }}>
                  {services.map((s) => {
                    const cell = r.cells.find((c) => c.service === s.id)
                    if (!cell) return null
                    return (
                      <React.Fragment key={s.id}>
                        <span className="small">{s.name}</span>
                        <span className="text-end">{ruleCell(r, s, cell)}</span>
                      </React.Fragment>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </FormCard>
      )}

      {active === 'advanced' && (
        <FormCard title={t('Advanced')} note={t('Tuning values of the protections - change only when the defaults don\'t fit the equipment.')}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(22rem, 1fr))', gap: '1rem 1.5rem' }}>
            {advanced.map((a) => (
              <Field key={a.id} label={a.label} hint={a.hint}>
                <Unit unit={a.unit}>
                  <CFormInput
                    type="number"
                    step={a.step ?? 'any'}
                    min={limitsOf(a.bind).min}
                    max={limitsOf(a.bind).max}
                    invalid={outOf(limitsOf(a.bind), value(a.bind))}
                    value={value(a.bind) ?? ''}
                    onChange={(e) => set(a.bind, numOrNull(e.target.value))}
                    aria-label={a.label}
                  />
                </Unit>
              </Field>
            ))}
          </div>
        </FormCard>
      )}

      {active !== 'parents' && (
        <SaveRow
          busy={busy}
          onSave={save}
          saved={saved}
          title={t('Save the safety rules')}
          actions={
            <CButton
              color="secondary"
              variant="outline"
              disabled={busy}
              onClick={setDefaults}
              title={t('Every rule and value back to its default - then Save')}
            >
              {t('Set Default')}
            </CButton>
          }
        />
      )}
    </div>
  )
}

export default SystemTab

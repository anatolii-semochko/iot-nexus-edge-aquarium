import React, { useEffect, useState } from 'react'
import { CFormInput, CFormSelect, CInputGroupText } from '@coreui/react'
import { api } from 'src/api/client'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The building blocks of Service -> Settings' panes (AGENTS_TO_DO.md
// 2026-10-14): the commit-on-blur number field, the row label, the limit
// checks, and the core Message Levels with how each one sounds.

export const ORDER = ['min', 'errLow', 'warnLow', 'warnHigh', 'errHigh', 'max']
export const REQUIRED = new Set(['min', 'max'])
// the gauges and the supplies' drawings column, px (2026-10-15: was 190)
export const GAUGE_PX = 220
export const parse = (text) => (text.trim() === '' ? null : Number(text))
export const positive = (n) => n !== null && n > 0
export const nonNegative = (n) => n !== null && n >= 0
export const optionalPositive = (n) => n === null || n > 0

// Whether `limits` keep their order (unset ones skipped) and have a scale.
export const limitsValid = (limits) => {
  if (limits.min == null || limits.max == null || !(limits.min < limits.max)) return false
  const set = ORDER.map((f) => limits[f]).filter((v) => v != null && Number.isFinite(v))
  return set.every((v, i) => i === 0 || v >= set[i - 1])
}

// A number field committed on blur / Enter; `check(value)` - whether it
// may be saved (shown red otherwise, the saved value stays).
export const NumberCell = ({ value, onCommit, check = () => true, placeholder, label, step = 'any', width, disabled }) => {
  const [text, setText] = useState(value ?? '')
  const [synced, setSynced] = useState(value)
  const [bad, setBad] = useState(false)
  if (value !== synced) {
    setSynced(value)
    setText(value ?? '')
    setBad(false)
  }
  const commit = () => {
    const n = parse(String(text))
    if (Number.isNaN(n) || !check(n)) return setBad(true)
    setBad(false)
    if (n !== value) onCommit(n)
  }
  return (
    <CFormInput
      type="number"
      step={step}
      value={text}
      placeholder={placeholder}
      invalid={bad}
      disabled={disabled}
      aria-label={label}
      title={bad ? t('{{label}}: not a valid value', { label }) : label}
      style={width ? { maxWidth: width } : undefined}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  )
}

export const RowLabel = ({ children, color, title }) => (
  <CInputGroupText className="fw-semibold" style={{ width: '6rem', color }} title={title}>
    {children}
  </CInputGroupText>
)

export const SmallIcon = ({ children }) => (
  <span className="d-inline-block me-1" style={{ width: '1.15rem', height: '1.15rem' }}>
    {children}
  </span>
)

// How a core Message Level sounds (Settings -> Message Levels, nexus-edge).
export const soundOf = (row) => {
  if (!row || row.mode === 'off') return 'silent'
  if (row.mode === 'constant') return 'continuous'
  const beeps = `${row.beep_count ?? 1} ${row.mode === 'longBeep' ? 'long' : 'short'} beep${row.beep_count === 1 ? '' : 's'}`
  return row.repeat_seconds > 0 ? t('{{beeps}} every {{repeat_seconds}} s', { beeps, repeat_seconds: row.repeat_seconds }) : `${beeps} once`
}

// The core Message Levels (nexus-edge Settings -> Message Levels): rows
// {type, level, mode, beep_count, repeat_seconds}; [] while loading.
export const useMessageLevels = () => {
  const [rows, setRows] = useState([])
  useEffect(() => {
    api
      .listMessageLevels()
      .then(setRows)
      .catch(() => setRows([]))
  }, [])
  return rows
}

// A WEM level select of one message type - each option says how it sounds.
export const LevelSelect = ({ rows, type, value, onChange, label, size }) => (
  <CFormSelect
    size={size}
    value={value ?? ''}
    aria-label={label}
    title={label}
    onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
  >
    <option value="">{t('No message')}</option>
    {rows
      .filter((r) => r.type === type)
      .sort((a, b) => a.level - b.level)
      .map((r) => (
        <option key={r.level} value={r.level}>
          {t('Level')} {r.level} - {soundOf(r)}
        </option>
      ))}
  </CFormSelect>
)

// The responsive layout of a pane's rows (container queries on the card):
// wide - the gauge left of the fields; medium - the gauge above them;
// narrow (a phone) - the fields of a row wrap instead of shrinking.
export const ROW_CSS = `
  .aq-settings-card { container-type: inline-size; }
  .aq-parameter-row + .aq-parameter-row { border-top: 1px solid var(--cui-border-color-translucent); padding-top: 1rem; }
  @container (max-width: 52rem) {
    .aq-parameter-row { flex-direction: column; align-items: stretch !important; }
    .aq-parameter-row > svg { align-self: center; }
    /* the fields' flex-basis (a width) would become a height in a column */
    .aq-parameter-row > div { flex: none !important; }
  }
  @container (max-width: 34rem) {
    .aq-parameter-row .input-group > .form-control, .aq-parameter-row .input-group > .form-select { min-width: 5.5rem; }
    .aq-parameter-row .input-group > .input-group-text { white-space: normal; }
  }
`

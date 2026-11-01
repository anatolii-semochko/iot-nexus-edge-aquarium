import React, { useState } from 'react'
import { CButton, CCol, CFormInput, CFormLabel, CFormSelect, CFormSwitch, CInputGroup, CInputGroupText, CRow } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilPlus, cilX } from '@coreui/icons'
import { api } from 'src/api/client'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium')

// Small form kit shared by the aquarium modules' settings sections and
// panels (AGENTS_TO_DO.md 2026-10-09). Module-level components - defined
// inside a section they'd remount on every render and lose input focus.

const num = (text) => (text === '' ? null : Number(text))

export const NumberField = ({ label, value, onChange, unit, step = 'any', min, max, invalid, placeholder, help }) => (
  <div className="mb-2">
    {label && <CFormLabel className="small mb-1">{label}</CFormLabel>}
    <CInputGroup size="sm">
      <CFormInput
        type="number"
        step={step}
        min={min}
        max={max}
        value={value ?? ''}
        placeholder={placeholder}
        invalid={invalid}
        onChange={(e) => onChange(num(e.target.value))}
      />
      {unit && <CInputGroupText>{unit}</CInputGroupText>}
    </CInputGroup>
    {help && <div className={`small ${invalid ? 'text-danger' : 'text-body-secondary'}`}>{help}</div>}
  </div>
)

export const TextField = ({ label, value, onChange, placeholder }) => (
  <div className="mb-2">
    {label && <CFormLabel className="small mb-1">{label}</CFormLabel>}
    <CFormInput size="sm" value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  </div>
)

export const SwitchField = ({ label, checked, onChange, disabled }) => (
  <CFormSwitch className="mb-2" label={label} checked={Boolean(checked)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
)

export const SelectField = ({ label, value, onChange, options }) => (
  <div className="mb-2">
    {label && <CFormLabel className="small mb-1">{label}</CFormLabel>}
    <CFormSelect size="sm" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, text, disabled]) => (
        <option key={v} value={v} disabled={disabled}>
          {text}
        </option>
      ))}
    </CFormSelect>
  </div>
)

/**
 * A 24-hour "HH:MM" time field. A native `<input type="time">` shows 12h
 * AM/PM or 24h by the BROWSER's locale (aquarium-light-control's
 * PeriodStartInput, 2026-09-10) - so a validated text field: typing
 * stays local, a valid time is committed on blur / Enter, anything else
 * reverts. `endOfDay` - "24:00" is allowed (a window's end).
 */
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/
const normalizeTime = (text, endOfDay) => {
  const t = text.trim().replace(/[.,;\s]/, ':')
  if (endOfDay && /^24:?00$/.test(t)) return '24:00'
  const m = TIME_RE.exec(t.includes(':') ? t : t.length > 2 ? `${t.slice(0, -2)}:${t.slice(-2)}` : `${t}:00`)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}
export const TimeInput = ({ value, onChange, endOfDay = false, invalid, size = 'sm', ...rest }) => {
  const [text, setText] = useState(value ?? '')
  const [synced, setSynced] = useState(value)
  if (value !== synced) {
    setSynced(value)
    setText(value ?? '')
  }
  const commit = () => {
    const t = normalizeTime(text, endOfDay)
    if (t === null) return setText(value ?? '')
    setText(t)
    if (t !== value) onChange(t)
  }
  return (
    <CFormInput
      size={size}
      inputMode="numeric"
      maxLength={5}
      placeholder={tr('HH:MM')}
      value={text}
      invalid={invalid}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      style={{ fontVariantNumeric: 'tabular-nums' }}
      {...rest}
    />
  )
}

// A schedule row's remove button - at the right end of its row.
const RemoveButton = ({ onClick, disabled, title }) => (
  <CButton color="secondary" variant="outline" disabled={disabled} onClick={onClick} title={title} aria-label={title}>
    <CIcon icon={cilX} />
  </CButton>
)

// A schedule's label with its Add button on the right (form actions sit on the right).
const ListHeader = ({ label, onAdd, canAdd, addTitle }) => (
  <div className="d-flex justify-content-between align-items-center mb-1">
    <CFormLabel className="small mb-0">{label}</CFormLabel>
    <CButton size="sm" color="secondary" variant="outline" disabled={!canAdd} onClick={onAdd} title={addTitle} aria-label={addTitle}>
      <CIcon icon={cilPlus} />
    </CButton>
  </div>
)

/**
 * A list of "HH:MM" times, `min`..`max` entries (water change: 1..24) -
 * one row each, its remove button at the right. `conflicts` - {index:
 * reason} of rows to highlight (e.g. outside a parent service's schedule).
 */
export const TimesField = ({ label, times, onChange, min = 1, max = 24, help, conflicts = {} }) => (
  <div className="mb-2">
    <ListHeader
      label={label}
      canAdd={times.length < max}
      onAdd={() => onChange([...times, times[times.length - 1] ?? '12:00'])}
      addTitle={tr('Add a time')}
    />
    <CRow className="g-2">
      {times.map((t, i) => (
        <CCol xs={6} md={4} key={i}>
          <CInputGroup size="sm" title={conflicts[i]}>
            <TimeInput
              value={t}
              invalid={Boolean(conflicts[i])}
              onChange={(v) => onChange(times.map((x, j) => (j === i ? v : x)))}
              aria-label={tr('Time')}
            />
            <RemoveButton disabled={times.length <= min} onClick={() => onChange(times.filter((_, j) => j !== i))} title={tr('Remove {{t}}', { t })} />
          </CInputGroup>
        </CCol>
      ))}
    </CRow>
    {help && <div className="small text-body-secondary mt-1">{help}</div>}
  </div>
)

/**
 * Daily on/off windows; a window may cross midnight, "24:00" = end of day.
 * One aligned row per window, its remove button at the right; `conflicts`
 * as in TimesField.
 */
export const WindowsField = ({ label, windows, onChange, max = 6, conflicts = {} }) => (
  <div className="mb-2">
    <ListHeader
      label={label}
      canAdd={windows.length < max}
      onAdd={() => onChange([...windows, { on: '08:00', off: '09:00' }])}
      addTitle={tr('Add a window')}
    />
    {windows.length === 0 && <div className="small text-body-secondary">{tr('Never')}</div>}
    {windows.map((w, i) => (
      <CInputGroup size="sm" className="mb-1" key={i} title={conflicts[i]}>
        <CInputGroupText style={{ width: '3rem' }}>{tr('On')}</CInputGroupText>
        <TimeInput
          value={w.on}
          invalid={Boolean(conflicts[i])}
          onChange={(v) => onChange(windows.map((x, j) => (j === i ? { ...x, on: v } : x)))}
          aria-label={tr('On')}
        />
        <CInputGroupText style={{ width: '3rem' }}>{tr('Off')}</CInputGroupText>
        <TimeInput
          endOfDay
          value={w.off}
          invalid={Boolean(conflicts[i])}
          onChange={(v) => onChange(windows.map((x, j) => (j === i ? { ...x, off: v } : x)))}
          aria-label={tr('Off')}
        />
        <RemoveButton onClick={() => onChange(windows.filter((_, j) => j !== i))} title={tr('Remove {{on}}-{{off}}', { on: w.on, off: w.off })} />
      </CInputGroup>
    ))}
  </div>
)

/** A one-shot command to a process (the core's process commands - not its config). */
export const sendAction = (processId, action, extra = {}) => api.sendProcessCommand(processId, action, extra)

/** A number for display: at most `decimals` digits after the point, no trailing zeros. */
export const formatNumber = (value, decimals = 2) => String(Number(value.toFixed(decimals)))

/** Read-only label/value row used by the panels; numbers keep at most `decimals` digits. */
// A process panel's frame in the Processes table: the core panels' own
// padding (the row's cell has none) - a gap around the content and before
// the next row (AGENTS_TO_DO.md 2026-10-15).
export const PanelFrame = ({ children }) => <div className="pt-1 pb-3 px-2">{children}</div>

export const Stat = ({ label, value, unit, tone, decimals }) => (
  <div className="d-flex justify-content-between small py-1 border-bottom">
    <span className="text-body-secondary">{label}</span>
    <span className={tone ? `text-${tone} fw-semibold` : 'fw-semibold'}>
      {typeof value === 'number' ? formatNumber(value, decimals) : (value ?? '-')}
      {value !== null && value !== undefined && unit ? ` ${unit}` : ''}
    </span>
  </div>
)

/**
 * Signaling (R1): the message groups whose WEM this node shows - LEDs
 * (worst of its own state and these groups) and its buzzer (these groups,
 * by Message Levels). `groups` - the core's message groups.
 */
export const SignalingField = ({ groups, value, onChange, hasLeds = true }) => (
  <div>
    <div className="small text-body-secondary mb-2">
      {tr('Message groups this node signals')}{hasLeds ? tr('- on its LEDs (with its own state) and its buzzer') : tr('- on its buzzer')}{tr('. None = the buzzer stays silent')}{hasLeds ? tr('and the LEDs show only the node itself') : ''}.
    </div>
    {(groups ?? []).length === 0 ? (
      <div className="text-body-secondary small">{tr('No message groups yet - add some in Settings.')}</div>
    ) : (
      groups.map((g) => (
        <CFormSwitch
          key={g.id}
          label={g.name}
          checked={(value ?? []).includes(g.id)}
          onChange={(e) => onChange(e.target.checked ? [...(value ?? []), g.id] : (value ?? []).filter((id) => id !== g.id))}
        />
      ))
    )}
  </div>
)

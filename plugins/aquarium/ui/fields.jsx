import React from 'react'
import { CButton, CCol, CFormInput, CFormLabel, CFormSelect, CFormSwitch, CInputGroup, CInputGroupText, CRow } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilMinus, cilPlus } from '@coreui/icons'
import { api } from 'src/api/client'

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
  <CFormSwitch
    className="mb-2"
    label={label}
    checked={Boolean(checked)}
    disabled={disabled}
    onChange={(e) => onChange(e.target.checked)}
  />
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

const PlusMinus = ({ onAdd, onRemove, canAdd, canRemove }) => (
  <div className="d-flex gap-1">
    <CButton size="sm" color="secondary" variant="outline" disabled={!canRemove} onClick={onRemove} aria-label="Remove">
      <CIcon icon={cilMinus} />
    </CButton>
    <CButton size="sm" color="secondary" variant="outline" disabled={!canAdd} onClick={onAdd} aria-label="Add">
      <CIcon icon={cilPlus} />
    </CButton>
  </div>
)

/** A list of "HH:MM" times, `min`..`max` entries (water change: 1..24). */
export const TimesField = ({ label, times, onChange, min = 1, max = 24, help }) => (
  <div className="mb-2">
    <div className="d-flex justify-content-between align-items-center mb-1">
      <CFormLabel className="small mb-0">{label}</CFormLabel>
      <PlusMinus
        canAdd={times.length < max}
        canRemove={times.length > min}
        onAdd={() => onChange([...times, times[times.length - 1] ?? '12:00'])}
        onRemove={() => onChange(times.slice(0, -1))}
      />
    </div>
    <CRow className="g-1">
      {times.map((t, i) => (
        <CCol xs={6} md={4} key={i}>
          <CFormInput
            size="sm"
            type="time"
            value={t}
            onChange={(e) => onChange(times.map((x, j) => (j === i ? e.target.value : x)))}
          />
        </CCol>
      ))}
    </CRow>
    {help && <div className="small text-body-secondary mt-1">{help}</div>}
  </div>
)

/** Daily on/off windows; a window may cross midnight, "24:00" = end of day. */
export const WindowsField = ({ label, windows, onChange, max = 6 }) => (
  <div className="mb-2">
    <div className="d-flex justify-content-between align-items-center mb-1">
      <CFormLabel className="small mb-0">{label}</CFormLabel>
      <PlusMinus
        canAdd={windows.length < max}
        canRemove={windows.length > 0}
        onAdd={() => onChange([...windows, { on: '08:00', off: '09:00' }])}
        onRemove={() => onChange(windows.slice(0, -1))}
      />
    </div>
    {windows.length === 0 && <div className="small text-body-secondary">Never</div>}
    {windows.map((w, i) => (
      <CInputGroup size="sm" className="mb-1" key={i}>
        <CInputGroupText>On</CInputGroupText>
        <CFormInput type="time" value={w.on} onChange={(e) => onChange(windows.map((x, j) => (j === i ? { ...x, on: e.target.value } : x)))} />
        <CInputGroupText>Off</CInputGroupText>
        <CFormInput type="time" value={w.off === '24:00' ? '23:59' : w.off} onChange={(e) => onChange(windows.map((x, j) => (j === i ? { ...x, off: e.target.value } : x)))} />
      </CInputGroup>
    ))}
  </div>
)

/** A one-shot command to a process (`config.actionRequest`, monotonic id). */
export const sendAction = (processId, action, extra = {}) =>
  api.setProcessConfig(processId, { actionRequest: { id: Date.now(), action, ...extra } })

/** A number for display: at most `decimals` digits after the point, no trailing zeros. */
export const formatNumber = (value, decimals = 2) => String(Number(value.toFixed(decimals)))

/** Read-only label/value row used by the panels; numbers keep at most `decimals` digits. */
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
      Message groups this node signals{hasLeds ? ' - on its LEDs (with its own state) and its buzzer' : ' - on its buzzer'}. None = the
      buzzer stays silent{hasLeds ? ' and the LEDs show only the node itself' : ''}.
    </div>
    {(groups ?? []).length === 0 ? (
      <div className="text-body-secondary small">No message groups yet - add some in Settings.</div>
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

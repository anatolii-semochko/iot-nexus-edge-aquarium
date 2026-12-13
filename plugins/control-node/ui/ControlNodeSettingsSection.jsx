import React, { useState } from 'react'
import { CButton, CCol, CFormSelect, CRow } from '@coreui/react'
import NumericStepper from 'src/views/devices/NumericStepper'
import { packageT } from 'src/i18n'

const t = packageT('control-node')

// the defaults the process itself falls back to (plugins/control-node/process.ts DEFAULTS)
const DEFAULT_CURVE = [
  { t: 45, p: 0 },
  { t: 55, p: 40 },
  { t: 65, p: 70 },
  { t: 75, p: 100 },
]
const MAX_CURVE_POINTS = 6

// the tab labels: shown translated, compared lowercased (ProcessSettingsModal's itemKey)
const TAB_CLIMATE = t('Climate')
const TAB_SUPPLY = t('Supply')
const TAB_FAN = t('Fan')
const isTab = (active, label) => active === label.toLowerCase()

const Field = ({ label, value, onCommit, min, max, step = 1, precision = 0 }) => (
  <CCol xs="auto">
    <div className="small text-body-secondary">{label}</div>
    <NumericStepper
      value={value}
      step={step}
      min={min}
      max={max}
      precision={precision}
      editable
      onCommit={onCommit}
    />
  </CCol>
)

// four thresholds of one reading, the error ones outside the warning ones
const RangeRows = ({ title, unit, keys, state, update, min, max, step, precision }) => {
  const [errMin, warnMin, warnMax, errMax] = keys
  return (
    <div className="mb-3">
      <div className="fw-semibold mb-1">
        {title}, {unit}
      </div>
      <CRow className="g-3">
        <Field label={t('Error below')} value={state[errMin]} onCommit={(v) => update({ [errMin]: v })} {...{ min, max, step, precision }} />
        <Field label={t('Warning below')} value={state[warnMin]} onCommit={(v) => update({ [warnMin]: v })} {...{ min, max, step, precision }} />
        <Field label={t('Warning above')} value={state[warnMax]} onCommit={(v) => update({ [warnMax]: v })} {...{ min, max, step, precision }} />
        <Field label={t('Error above')} value={state[errMax]} onCommit={(v) => update({ [errMax]: v })} {...{ min, max, step, precision }} />
      </CRow>
    </div>
  )
}

// the curve "temperature -> %" drawn small, the points marked
const CurvePreview = ({ curve }) => {
  const W = 320
  const H = 120
  const P = { l: 30, r: 8, t: 8, b: 20 }
  const T0 = 20
  const T1 = 90
  const x = (v) => P.l + ((v - T0) / (T1 - T0)) * (W - P.l - P.r)
  const y = (p) => H - P.b - (p / 100) * (H - P.t - P.b)
  const pts = [...curve].sort((a, b) => a.t - b.t)
  if (pts.length === 0) return null
  const line = [
    [T0, pts[0].p],
    ...pts.map((p) => [p.t, p.p]),
    [T1, pts[pts.length - 1].p],
  ]
    .map(([tt, p], i) => `${i ? 'L' : 'M'}${x(tt).toFixed(1)} ${y(p).toFixed(1)}`)
    .join(' ')
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: W }}>
      {[0, 50, 100].map((p) => (
        <g key={p}>
          <line x1={P.l} x2={W - P.r} y1={y(p)} y2={y(p)} stroke="var(--cui-border-color)" />
          <text x={4} y={y(p) + 4} fontSize="10" fill="var(--cui-secondary-color)">
            {p}%
          </text>
        </g>
      ))}
      {[20, 40, 60, 80].map((tt) => (
        <text key={tt} x={x(tt)} y={H - 6} fontSize="10" textAnchor="middle" fill="var(--cui-secondary-color)">
          {tt}°
        </text>
      ))}
      <path d={line} fill="none" stroke="var(--cui-info)" strokeWidth="2" />
      {pts.map((p, i) => (
        <circle key={i} cx={x(p.t)} cy={y(p.p)} r="3.5" fill="var(--cui-info)" />
      ))}
    </svg>
  )
}

/**
 * The Control Node's settings (the process's Settings popup, three tabs):
 * the enclosure climate's ranges, the Pi's 5 V supply range, the fan - its
 * mode, the temperature it follows and the curve "temperature -> %". Staged
 * into `extraConfigRef` (registered with '*': several top-level config
 * fields), saved by the popup's Save.
 */
const ControlNodeSettingsSection = ({ process, extraConfigRef, activeSettingsTab }) => {
  const c = process.config ?? {}
  const [state, setState] = useState(() => ({
    envTempMin: c.envTempMin ?? 10,
    envTempWarnMin: c.envTempWarnMin ?? 15,
    envTempWarnMax: c.envTempWarnMax ?? 35,
    envTempMax: c.envTempMax ?? 40,
    envHumidityMin: c.envHumidityMin ?? 10,
    envHumidityWarnMin: c.envHumidityWarnMin ?? 20,
    envHumidityWarnMax: c.envHumidityWarnMax ?? 80,
    envHumidityMax: c.envHumidityMax ?? 90,
    supplyVoltMin: c.supplyVoltMin ?? 4.75,
    supplyVoltWarnMin: c.supplyVoltWarnMin ?? 4.9,
    supplyVoltWarnMax: c.supplyVoltWarnMax ?? 5.4,
    supplyVoltMax: c.supplyVoltMax ?? 5.5,
    fanMode: c.fanMode ?? 'auto',
    fanSource: c.fanSource ?? 'max',
    fanManualPercent: c.fanManualPercent ?? 50,
    fanHysteresisC: c.fanHysteresisC ?? 3,
    fanCurve: Array.isArray(c.fanCurve) && c.fanCurve.length ? c.fanCurve : DEFAULT_CURVE,
  }))

  const update = (patch) => {
    const next = { ...state, ...patch }
    setState(next)
    extraConfigRef.current = next
  }
  const setPoint = (i, patch) =>
    update({ fanCurve: state.fanCurve.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const addPoint = () => {
    const last = state.fanCurve[state.fanCurve.length - 1] ?? { t: 60, p: 50 }
    update({ fanCurve: [...state.fanCurve, { t: Math.min(95, last.t + 5), p: 100 }] })
  }
  const removePoint = (i) => update({ fanCurve: state.fanCurve.filter((_, j) => j !== i) })

  return (
    <div>
      {isTab(activeSettingsTab, TAB_CLIMATE) && (
        <>
          <RangeRows
            title={t('Enclosure temperature')}
            unit="°C"
            keys={['envTempMin', 'envTempWarnMin', 'envTempWarnMax', 'envTempMax']}
            state={state}
            update={update}
            min={-40}
            max={100}
          />
          <RangeRows
            title={t('Enclosure humidity')}
            unit="%"
            keys={['envHumidityMin', 'envHumidityWarnMin', 'envHumidityWarnMax', 'envHumidityMax']}
            state={state}
            update={update}
            min={0}
            max={100}
          />
        </>
      )}

      {isTab(activeSettingsTab, TAB_SUPPLY) && (
        <RangeRows
          title={t("The Pi's 5 V supply")}
          unit="V"
          keys={['supplyVoltMin', 'supplyVoltWarnMin', 'supplyVoltWarnMax', 'supplyVoltMax']}
          state={state}
          update={update}
          min={0}
          max={6}
          step={0.05}
          precision={2}
        />
      )}

      {isTab(activeSettingsTab, TAB_FAN) && (
        <>
          <CRow className="g-3 mb-3">
            <CCol xs="auto">
              <div className="small text-body-secondary">{t('Mode')}</div>
              <CFormSelect value={state.fanMode} onChange={(e) => update({ fanMode: e.target.value })}>
                <option value="auto">{t('Auto - by the curve')}</option>
                <option value="manual">{t('Manual - a fixed speed')}</option>
                <option value="off">{t('Off - the node decides (100 %)')}</option>
              </CFormSelect>
            </CCol>
            {state.fanMode === 'auto' && (
              <CCol xs="auto">
                <div className="small text-body-secondary">{t('Follows')}</div>
                <CFormSelect value={state.fanSource} onChange={(e) => update({ fanSource: e.target.value })}>
                  <option value="max">{t('The hotter: Pi SoC or enclosure')}</option>
                  <option value="soc">{t('Pi SoC')}</option>
                  <option value="enclosure">{t('Enclosure')}</option>
                </CFormSelect>
              </CCol>
            )}
            {state.fanMode === 'manual' && (
              <Field
                label={t('Speed, %')}
                value={state.fanManualPercent}
                onCommit={(v) => update({ fanManualPercent: v })}
                min={0}
                max={100}
                step={5}
              />
            )}
            {state.fanMode === 'auto' && (
              <Field
                label={t('Hysteresis, °C')}
                value={state.fanHysteresisC}
                onCommit={(v) => update({ fanHysteresisC: v })}
                min={0}
                max={10}
                step={0.5}
                precision={1}
              />
            )}
          </CRow>

          {state.fanMode === 'auto' && (
            <CRow className="g-3">
              <CCol md={6}>
                <div className="fw-semibold mb-1">{t('Curve: temperature -> speed')}</div>
                {state.fanCurve.map((p, i) => (
                  <CRow key={i} className="g-2 align-items-end mb-1">
                    <Field
                      label={t('°C')}
                      value={p.t}
                      onCommit={(v) => setPoint(i, { t: v })}
                      min={0}
                      max={100}
                    />
                    <Field
                      label={t('%')}
                      value={p.p}
                      onCommit={(v) => setPoint(i, { p: v })}
                      min={0}
                      max={100}
                      step={5}
                    />
                    <CCol xs="auto">
                      <CButton
                        color="secondary"
                        variant="ghost"
                        size="sm"
                        disabled={state.fanCurve.length <= 2}
                        onClick={() => removePoint(i)}
                        title={t('Remove the point')}
                      >
                        ✕
                      </CButton>
                    </CCol>
                  </CRow>
                ))}
                <CButton
                  color="secondary"
                  variant="outline"
                  size="sm"
                  className="mt-1"
                  disabled={state.fanCurve.length >= MAX_CURVE_POINTS}
                  onClick={addPoint}
                >
                  {t('Add a point')}
                </CButton>
                <div className="small text-body-secondary mt-2">
                  {t(
                    'Below the first point - its speed, above the last - its speed; the firmware raises 1-19 % to its minimum (20 %). No temperature or no pulse - the node runs the fan at 100 %.',
                  )}
                </div>
              </CCol>
              <CCol md={6}>
                <CurvePreview curve={state.fanCurve} />
              </CCol>
            </CRow>
          )}
        </>
      )}
    </div>
  )
}

ControlNodeSettingsSection.settingsTabs = [TAB_CLIMATE, TAB_SUPPLY, TAB_FAN]

export default ControlNodeSettingsSection

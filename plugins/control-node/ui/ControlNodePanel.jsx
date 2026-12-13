import React from 'react'
import { CBadge, CCol, CRow } from '@coreui/react'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import { useDeviceValue } from 'src/views/processes/useDeviceValue'
import RoundGauge from 'src/components/indicators/RoundGauge'
import StatusIndicator from 'src/components/indicators/StatusIndicator'
import {
  MINI_BORDER_WIDTH,
  MINI_INDICATOR_SIZE,
} from 'src/components/indicators/constants'
import StatTile from 'src/components/StatTile'
import KeyValue from 'src/components/KeyValue'
import SeriesChart from 'src/components/charts/SeriesChart'
import { packageT } from 'src/i18n'

const t = packageT('control-node')

// the heartbeat moved within this many seconds - the node is alive
// (the firmware counts every second; the process reads every tick)
const NODE_ALIVE_S = 5
const GAUGE_R = 62
const GAUGE_BOX = GAUGE_R * 2 + 12

/**
 * The Raspberry Control Node's panel (2026-11-28, the design the user took
 * "as is"): reading only - the settings are in the process's Settings popup
 * (ControlNodeSettingsSection.jsx). Status line (node alive, NexusEdge pulse,
 * fan mode) / four gauges (enclosure temperature and humidity with the
 * process's warning / error zones, the Pi's SoC, the fan's duty) / the Pi's
 * 5 V supply / the LED, buzzer and Mute mirrors / today's chart (SeriesChart -
 * the cursor line with every series' value). A module the board lacks shows
 * as absent (grey), not as zero.
 */
const Gauge = ({ value, limits, unit, decimals, label, absent }) => (
  <div className="text-center">
    <svg width={GAUGE_BOX} height={GAUGE_BOX - 14} viewBox={`0 0 ${GAUGE_BOX} ${GAUGE_BOX - 14}`}>
      <RoundGauge
        x={GAUGE_BOX / 2}
        y={GAUGE_BOX / 2}
        r={GAUGE_R}
        value={value}
        limits={limits}
        unit={unit}
        decimals={decimals}
        state={absent ? 'absent' : 'active'}
      />
    </svg>
    <div className="small text-body-secondary">{absent ? `${label} - ${t('no sensor')}` : label}</div>
  </div>
)

const Mirror = ({ deviceId, color, label }) => {
  const value = useDeviceValue(deviceId)
  if (deviceId == null) return null
  return (
    <div className="text-center" style={{ width: 64 }}>
      <StatusIndicator
        active={value === true || value === 1}
        color={color}
        size={MINI_INDICATOR_SIZE}
        borderWidth={MINI_BORDER_WIDTH}
      />
      <div className="small text-body-secondary mt-1">{label}</div>
    </div>
  )
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export const ControlNodePanel = ({ process }) => {
  const live = useProcessLiveState(process.id)
  const m = live.metrics ?? process.metrics ?? {}
  const c = process.config ?? {}
  const key = (k) => `process:${process.id}:${k}`

  const heartbeatAge = num(m.heartbeatAgeS)
  const nodeAlive = heartbeatAge !== undefined && heartbeatAge <= NODE_ALIVE_S
  const failsafe = m.fanFailsafe === 1
  const fanMode = c.fanMode ?? 'auto'
  const fanModeText =
    fanMode === 'manual' ? t('manual') : fanMode === 'off' ? t('the node decides') : t('auto (curve)')

  const climate = (min, max, warnMin, warnMax) => ({
    errLow: min,
    warnLow: warnMin,
    warnHigh: warnMax,
    errHigh: max,
  })
  const tempLimits = {
    min: 0,
    max: 60,
    ...climate(c.envTempMin, c.envTempMax, c.envTempWarnMin, c.envTempWarnMax),
  }
  const humLimits = {
    min: 0,
    max: 100,
    ...climate(c.envHumidityMin, c.envHumidityMax, c.envHumidityWarnMin, c.envHumidityWarnMax),
  }
  // the SoC: the fan curve's last point - full speed from there (yellow), 85 C - the Pi throttles (red)
  const curve = Array.isArray(c.fanCurve) ? c.fanCurve : []
  const fullAt = curve.length ? Math.max(...curve.map((p) => p.t)) : 75
  const socLimits = { min: 20, max: 90, warnHigh: fullAt, errHigh: 85 }
  const fanLimits = { min: 0, max: 100 }
  const voltLimits = [
    { value: c.supplyVoltWarnMin, level: 'warning', label: t('warning') },
    { value: c.supplyVoltMin, level: 'critical', label: t('error') },
    { value: c.supplyVoltWarnMax, level: 'warning' },
    { value: c.supplyVoltMax, level: 'critical' },
  ].filter((l) => typeof l.value === 'number')

  const voltage = num(m.voltage)
  const voltZone =
    voltage === undefined
      ? null
      : (c.supplyVoltMin != null && voltage < c.supplyVoltMin) ||
          (c.supplyVoltMax != null && voltage > c.supplyVoltMax)
        ? 'danger'
        : (c.supplyVoltWarnMin != null && voltage < c.supplyVoltWarnMin) ||
            (c.supplyVoltWarnMax != null && voltage > c.supplyVoltWarnMax)
          ? 'warning'
          : null

  return (
    <div className="pt-0 pb-3 px-2">
      <div className="d-flex flex-wrap align-items-center gap-3 mb-3">
        <CBadge color={nodeAlive ? 'success' : 'danger'}>
          {nodeAlive ? t('Node alive') : t('Node silent')}
        </CBadge>
        {heartbeatAge !== undefined && (
          <span className="small text-body-secondary">
            {t('heartbeat {{s}} s ago', { s: heartbeatAge })}
          </span>
        )}
        <CBadge color={c.pulseDeviceId != null ? 'success' : 'secondary'}>
          {t('Pulse to the node')}
        </CBadge>
        <span className="small text-body-secondary">
          {t('Fan')}: {fanModeText}
        </span>
        {failsafe && <CBadge color="danger">{t('Fan failsafe 100 %')}</CBadge>}
      </div>

      <CRow className="g-3 align-items-start mb-2">
        <CCol xs="auto">
          <Gauge
            value={num(m.temperature)}
            limits={tempLimits}
            unit="°C"
            decimals={1}
            label={t('Enclosure')}
            absent={num(m.temperature) === undefined}
          />
        </CCol>
        <CCol xs="auto">
          <Gauge
            value={num(m.humidity)}
            limits={humLimits}
            unit="%"
            decimals={0}
            label={t('Humidity')}
            absent={num(m.humidity) === undefined}
          />
        </CCol>
        <CCol xs="auto">
          <Gauge
            value={num(m.socTemp)}
            limits={socLimits}
            unit="°C"
            decimals={0}
            label={t('Pi SoC')}
            absent={num(m.socTemp) === undefined}
          />
        </CCol>
        <CCol xs="auto">
          <Gauge
            value={num(m.fanDuty)}
            limits={fanLimits}
            unit="%"
            decimals={0}
            label={failsafe ? t('Fan - failsafe') : t('Fan')}
            absent={num(m.fanDuty) === undefined}
          />
        </CCol>
        <CCol xs="auto" className="d-flex flex-column gap-3 pt-2">
          <StatTile label={t('Pi supply')} hint={t('INA226 on the 5 V rail')}>
            <span className={voltZone ? `text-${voltZone}` : undefined}>
              <KeyValue value={voltage} decimals={2} unit="V" />
            </span>
          </StatTile>
          <StatTile label={t('Current / power')} hint={t('Needs the shunt value in the firmware')}>
            <KeyValue value={num(m.current)} decimals={2} unit="A" /> ·{' '}
            <KeyValue value={num(m.power)} decimals={1} unit="W" />
          </StatTile>
          <StatTile label={t('Fan command')} hint={t('What the process asks for')}>
            <KeyValue value={num(m.fanCommand)} decimals={0} unit="%" />
          </StatTile>
        </CCol>
      </CRow>

      <div className="d-flex flex-wrap gap-2 mb-3">
        <Mirror deviceId={c.ledGreenDeviceId} color="#1b9e3e" label={t('Green')} />
        <Mirror deviceId={c.ledYellowDeviceId} color="#f9b115" label={t('Yellow')} />
        <Mirror deviceId={c.ledRedDeviceId} color="#e55353" label={t('Red')} />
        <Mirror deviceId={c.buzzerDeviceId} color="#e55353" label={t('Buzzer')} />
        <Mirror deviceId={c.muteDeviceId} color="#0d6efd" label={t('Mute')} />
      </div>

      <SeriesChart
        keys={[
          [key('temperature'), key('socTemp')],
          key('humidity'),
          key('voltage'),
          [key('fanDuty'), key('fanCommand')],
        ]}
        labels={[t('Temperature, °C'), t('Humidity, %'), t('Pi supply, V'), t('Fan, %')]}
        legends={[[t('Enclosure'), t('Pi SoC')], null, null, [t('Duty'), t('Command')]]}
        limits={{
          [key('voltage')]: voltLimits,
          [key('temperature')]: [
            { value: c.envTempWarnMax, level: 'warning' },
            { value: c.envTempMax, level: 'critical' },
          ].filter((l) => typeof l.value === 'number'),
        }}
      />
    </div>
  )
}

export default ControlNodePanel

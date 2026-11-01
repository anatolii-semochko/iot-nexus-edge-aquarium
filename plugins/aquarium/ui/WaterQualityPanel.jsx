import React from 'react'
import { CBadge, CCol, CRow } from '@coreui/react'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import { PanelFrame } from './fields'
import { GAUGE_DEFS, gaugeSettings, zoneOf } from '../gauges.ts'
import { useAquariumGaugeConfig } from './useAquariumGaugeConfig'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium')

/**
 * Expandable-row panel of "aquarium-water-quality" (AGENTS_TO_DO.md
 * 2026-10-09) - each installed probe's value with its zone color (the
 * aquarium's gauge limits).
 */

const ITEMS = [
  ['o2', t('Dissolved O2'), '%', 1],
  ['o2mgl', t('Dissolved O2'), 'mg/L', 2],
  ['ec', t('Conductivity (EC)'), 'uS/cm', 0],
  ['tds', t('TDS (from EC)'), 'ppm', 0],
  ['no3', t('Nitrate NO3'), 'mg/L', 1],
  ['nh4', t('Ammonium NH4'), 'mg/L', 3],
]
const COLOR = { ok: 'success', warning: 'warning', error: 'danger' }
// these values' limits don't depend on the aquarium's snapshot
const STUB = { equipment: { volumeL: 0, pumpMaxLph: 0 }, waterChangeDailyPercent: 0 }

const WaterQualityPanel = ({ process }) => {
  const live = useProcessLiveState(process.id)
  const m = live.metrics ?? process.metrics ?? {}
  const gaugeConfig = useAquariumGaugeConfig(process.node_id)
  const limitsOf = (key) => {
    const g = GAUGE_DEFS.find((x) => x.id === key)
    return g ? gaugeSettings(gaugeConfig, g, g.values[0], STUB).limits : null
  }
  const installed = new Set([...(m.installed ?? []), ...(m.installed?.includes('ec') ? ['tds'] : [])])
  return (
    <PanelFrame>
      <CRow className="g-2">
        {ITEMS.filter(([key]) => installed.has(key)).map(([key, label, unit, digits]) => {
          const v = m[key]
          const limits = limitsOf(key)
          const zone = v === null || v === undefined ? 'error' : limits ? zoneOf(v, limits) : 'ok'
          return (
            <CCol xs={6} md={4} xl={2} key={key}>
              <div className="border rounded p-2 text-center h-100">
                <div className="small text-body-secondary">{label}</div>
                <div className="fs-4 fw-semibold">{v === null || v === undefined ? t('failed') : v.toFixed(digits)}</div>
                <div className="small">
                  {unit} {limits && <CBadge color={COLOR[zone]}>{zone}</CBadge>}
                </div>
              </div>
            </CCol>
          )
        })}
      </CRow>
    </PanelFrame>
  )
}

export default WaterQualityPanel

import React from 'react'
import {
  CButton,
  CFormInput,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { gaugeValues } from './gaugeModel'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Gauge configuration popup (AGENTS_TO_DO.md 2026-10-06, scale-config.png)
// - opened by the gear on a gauge, in any display mode. For now: the zone
// limits of each of the gauge's values, edited in the dashboard's own
// state like the rest of the demo (nothing is saved yet).

export const LIMIT_FIELDS = [
  ['min', t('Min')],
  ['errLow', t('Red <')],
  ['warnLow', t('Yellow <')],
  ['warnHigh', t('Yellow >')],
  ['errHigh', t('Red >')],
  ['max', t('Max')],
]

const num = (text) => (text === '' ? null : Number(text))

// `onLimitChange(valueKey, field, number | null)`
const GaugeConfigModal = ({ element, onClose, onLimitChange }) => (
  <CModal visible={Boolean(element)} onClose={onClose} alignment="center" size="lg">
    <CModalHeader>
      <CModalTitle>{element?.name}</CModalTitle>
    </CModalHeader>
    <CModalBody>
      {element && (
        <CTable small className="align-middle mb-0">
          <CTableHead>
            <CTableRow>
              <CTableHeaderCell>{t('Value')}</CTableHeaderCell>
              {LIMIT_FIELDS.map(([, label]) => (
                <CTableHeaderCell key={label}>{label}</CTableHeaderCell>
              ))}
            </CTableRow>
          </CTableHead>
          <CTableBody>
            {/* on/off activities have no limits */}
            {gaugeValues(element).filter((v) => !v.onoff).map((v) => (
              <CTableRow key={v.key}>
                <CTableDataCell className="text-nowrap">
                  {v.title}
                  {v.unit && <span className="text-body-secondary">, {v.unit}</span>}
                </CTableDataCell>
                {LIMIT_FIELDS.map(([field]) => (
                  <CTableDataCell key={field}>
                    <CFormInput
                      size="sm"
                      type="number"
                      step="any"
                      style={{ width: '5.5rem' }}
                      value={v.limits?.[field] ?? ''}
                      onChange={(e) => onLimitChange(v.key, field, num(e.target.value))}
                    />
                  </CTableDataCell>
                ))}
              </CTableRow>
            ))}
          </CTableBody>
        </CTable>
      )}
    </CModalBody>
    <CModalFooter>
      <CButton color="secondary" onClick={onClose}>
        {t('Close')}
      </CButton>
    </CModalFooter>
  </CModal>
)

export default GaugeConfigModal

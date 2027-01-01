import React from 'react'
import { CButton } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilCheckCircle, cilClock, cilWarning } from '@coreui/icons'
import { request } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import { packageT } from 'src/i18n'
import { PHOTO_ASPECT } from './PhotoBlock'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The cabinet's left part of a remote aquarium, where a local one has its photo (AGENTS_TO_DO.md 2026-12-31): the link
// to its system - when it last reported - and the changes on their way there. `remote` - {systemId, online, seenAt,
// url, changes, refresh} (AquariumFleet.jsx).

const STATES = {
  waiting: { icon: cilClock, color: 'text-warning', label: t('waits for the connection') },
  sent: { icon: cilClock, color: 'text-info', label: t('sent, no answer yet') },
  applied: { icon: cilCheckCircle, color: 'text-success', label: t('applied') },
  refused: { icon: cilWarning, color: 'text-danger', label: t('refused') },
}
const SHOWN = 6

// what a change is about: the sections of the settings, or the command
const NAMES = {
  heater: t('Heating'),
  aeration: t('Aeration'),
  waterChange: t('Water change'),
  uv: t('UV sterilizer'),
  pump: t('Circulation pump'),
  services: t('Services'),
  gauges: t('Limits and notifications'),
  cartridge: t('Water filter cartridges'),
  maintenance: t('Maintenance'),
  channels: t('Fertilizers'),
  timing: t('Fertilizers'),
  filterCleaned: t('Filter cleaned'),
  cartridgeReplaced: t('Cartridge replaced'),
  uvLampReplaced: t('UV lamp replaced'),
  cylinderReplaced: t('Cylinder replaced'),
}
export const changeName = ({ payload }) =>
  (payload.action ? [payload.action] : Object.keys(payload.sections ?? {})).map((k) => NAMES[k] ?? k).join(', ')

const RemoteBlock = ({ remote }) => {
  const { systemId, online, seenAt, url, refresh } = remote
  const changes = [...remote.changes].reverse().slice(0, SHOWN)
  const cancel = (id) =>
    request(`/fleet/systems/${systemId}/changes/${id}`, { method: 'DELETE' })
      .catch(() => {})
      .then(refresh)
  return (
    <div data-coreui-theme="light" className="p-3 d-flex flex-column gap-2" style={{ minHeight: '100%', aspectRatio: PHOTO_ASPECT, overflow: 'hidden', background: 'var(--cui-body-bg)', color: 'var(--cui-body-color)' }}>
      <div className="d-flex align-items-center gap-2">
        <span style={{ width: 12, height: 12, borderRadius: '50%', flex: 'none', background: online ? 'var(--cui-success)' : 'var(--cui-secondary)' }} />
        <span className="fw-semibold">{online ? t('Connected') : t('No connection')}</span>
        <span className="text-body-secondary small">{t('data of {{time}}', { time: formatSmartDateTime(seenAt) })}</span>
        {url && (
          <a className="ms-auto small" href={url} target="_blank" rel="noreferrer">
            {t('Its own system')}
          </a>
        )}
      </div>
      {!online && (
        <div className="small text-body-secondary">
          {t('The aquarium works on by itself. What you change here is applied as soon as the connection is back.')}
        </div>
      )}
      {changes.length > 0 && (
        <div className="small" style={{ overflowY: 'auto', minHeight: 0 }}>
          {changes.map((c) => (
            <div key={c.id} className="d-flex align-items-center gap-2 border-top py-1">
              <CIcon icon={STATES[c.status].icon} size="sm" className={`flex-shrink-0 ${STATES[c.status].color}`} />
              <span className="fw-semibold">{changeName(c)}</span>
              <span className="text-body-secondary flex-grow-1">
                {STATES[c.status].label}
                {c.error ? `: ${c.error}` : ''}
                {c.by ? ` · ${c.by}` : ''}
              </span>
              {c.status === 'waiting' && (
                <CButton size="sm" color="link" className="p-0 flex-shrink-0" onClick={() => cancel(c.id)}>
                  {t('Cancel')}
                </CButton>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default RemoteBlock

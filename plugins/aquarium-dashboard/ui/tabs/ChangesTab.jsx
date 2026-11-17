import React, { useEffect, useState } from 'react'
import { CAlert, CButton, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { api } from 'src/api/client'
import { NARROW_ONLY, SmartDateTime, WIDE_ONLY, WIDE_ONLY_INLINE, cx } from 'src/components/table/narrow'
import AuthorAvatar from '../../../aquarium/ui/AuthorAvatar'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// History -> Changes (AGENTS_TO_DO.md 2026-10-13): who changed which
// setting of this aquarium and when - the core command log's config
// changes (`/logs/commands`, action "config") of the aquarium's own
// processes (`processIds`), and the one-shot commands (action "command" -
// a calibration started, a cartridge replaced; before 2026-10-16 they came
// as a config's `actionRequest`) - shown as that action.
// Server-side pages.

const PAGE_SIZE = 25

// The command's changed sections (or the action it carried).
const whatOf = (value, action) => {
  if (!value || typeof value !== 'object') return ''
  if (action === 'command') return `action: ${value.action}`
  const { actionRequest, ...sections } = value
  const parts = Object.keys(sections)
  if (actionRequest?.action) parts.unshift(`action: ${actionRequest.action}`)
  return parts.join(', ')
}

const ChangesTab = ({ live }) => {
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const processIds = live.processes.map((p) => p.id)
  const key = processIds.join(',')
  useEffect(() => {
    let cancelled = false
    api
      .listCommandLogs({ processIds: key.split(',').map(Number), action: ['config', 'command'], page, pageSize: PAGE_SIZE })
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
  }, [key, page])

  if (error) return <CAlert color="danger">{error}</CAlert>
  if (!data) return <CSpinner size="sm" />
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE))
  return (
    <div className="d-flex flex-column gap-2">
      <CTable small hover responsive className="align-middle mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell>{t('When')}</CTableHeaderCell>
            <CTableHeaderCell>{t('Who')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Process')}</CTableHeaderCell>
            <CTableHeaderCell>{t('What')}</CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {data.items.map((row) => (
            <CTableRow key={row.id} title={JSON.stringify(row.value)}>
              <CTableDataCell className="small text-nowrap">
                <SmartDateTime iso={row.created_at} />
              </CTableDataCell>
              <CTableDataCell>
                <span className="d-inline-flex align-items-center gap-2 small">
                  <AuthorAvatar user={row.actor_user ? { roles: [], ...row.actor_user } : null} emptyTitle={row.source} />
                  {/* a phone: the avatar alone (its title names the person) */}
                  <span className={WIDE_ONLY_INLINE}>{row.actor_user?.display_name ?? row.actor_user?.username ?? row.source}</span>
                </span>
              </CTableDataCell>
              <CTableDataCell className={cx(WIDE_ONLY, 'small')}>{row.process_name}</CTableDataCell>
              <CTableDataCell className="small text-break">
                {whatOf(row.value, row.action)}
                <div className={cx(NARROW_ONLY, 'text-body-secondary')}>{row.process_name}</div>
              </CTableDataCell>
            </CTableRow>
          ))}
        </CTableBody>
      </CTable>
      {data.items.length === 0 && <div className="small text-body-secondary">{t('No changes yet.')}</div>}
      <div className="d-flex align-items-center justify-content-end gap-2">
        <span className="small text-body-secondary">
          {t('Page')} {page} {t('of')} {pages} ({data.total})
        </span>
        <CButton size="sm" color="secondary" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          {t('Newer')}
        </CButton>
        <CButton size="sm" color="secondary" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          {t('Older')}
        </CButton>
      </div>
    </div>
  )
}

export default ChangesTab

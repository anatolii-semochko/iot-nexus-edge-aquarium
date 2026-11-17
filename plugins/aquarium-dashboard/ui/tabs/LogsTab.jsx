import React, { useEffect, useState } from 'react'
import { CAlert, CButton, CCol, CFormSelect, CNav, CNavItem, CNavLink, CRow, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilBell, cilReload, cilX } from '@coreui/icons'
import { api } from 'src/api/client'
import IconButton from 'src/components/IconButton'
import ReadByAvatar from 'src/components/ReadByAvatar'
import ResetFiltersButton from 'src/components/ResetFiltersButton'
import TablePagination from 'src/components/table/TablePagination'
import TableSearchInput from 'src/components/table/TableSearchInput'
import { NARROW_ONLY, SmartDateTime, WIDE_ONLY, WIDE_ONLY_INLINE, cx } from 'src/components/table/narrow'
import { WEM_TYPE_META } from 'src/components/header/wemTypeMeta'
import { messageText, packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Logs tab (AGENTS_TO_DO.md 2026-10-06): the aquarium's WEM log - real
// data, the same `GET /log-messages` the header's notification center
// pages through, with its "X" (mark as read) per row - and, once read,
// who read it (ReadByAvatar, in the button's place). New / All, filter
// by type, process and text, server-side pagination. Live (2026-10-09):
// `processes` = the aquarium's own processes (its nodes' - by id); the
// list then shows only theirs (`processIds`). The demo shows all.

const TYPE_OPTIONS = [
  { key: 'all', icon: cilBell, color: 'secondary', label: t('All') },
  ...Object.entries(WEM_TYPE_META).map(([key, meta]) => ({ key, ...meta })),
]
const SCOPES = [
  { key: 'new', label: t('New') },
  { key: 'all', label: t('All') },
]

const LogsTab = ({ processes: scoped }) => {
  const [type, setType] = useState('all')
  const [scope, setScope] = useState('new')
  const [processId, setProcessId] = useState('')
  const [search, setSearch] = useState('')
  const [searchKey, setSearchKey] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [reload, setReload] = useState(0)
  const [processes, setProcesses] = useState([])

  const scopedIds = scoped?.map((p) => p.id).join(',')
  useEffect(() => {
    if (scoped) setProcesses(scoped)
    else api.listProcesses().then(setProcesses).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedIds])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .listProcessMessages({
        type,
        scope,
        processId: processId || undefined,
        processIds: scopedIds ? scopedIds.split(',').map(Number) : undefined,
        search: search || undefined,
        page,
        pageSize,
      })
      .then((result) => {
        if (cancelled) return
        setItems(result.items)
        setTotal(result.total)
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [type, scope, processId, search, page, pageSize, reload, scopedIds])

  // every filter change starts again from page 1
  const withPageReset = (setter) => (value) => {
    setPage(1)
    setter(value)
  }
  const dismiss = async (id) => {
    try {
      await api.hideMessage(id)
      setReload((r) => r + 1)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
        <div className="btn-group" role="group">
          {TYPE_OPTIONS.map((o) => (
            <CButton key={o.key} size="sm" color={o.color} variant={type === o.key ? undefined : 'outline'} onClick={() => withPageReset(setType)(o.key)}>
              <CIcon icon={o.icon} className="me-1" />
              {o.label}
            </CButton>
          ))}
        </div>
        <IconButton icon={cilReload} size="sm" center onClick={() => setReload((r) => r + 1)} ariaLabel={t('Reload')} />
      </div>
      <CNav variant="underline" className="mb-2">
        {SCOPES.map((s) => (
          <CNavItem key={s.key}>
            <CNavLink active={scope === s.key} style={{ cursor: 'pointer' }} onClick={() => withPageReset(setScope)(s.key)}>
              {s.label}
            </CNavLink>
          </CNavItem>
        ))}
      </CNav>
      <CRow className="mb-2 g-2">
        <CCol xs="auto">
          <CFormSelect size="sm" value={processId} onChange={(e) => withPageReset(setProcessId)(e.target.value)}>
            <option value="">{scoped ? t('All of this aquarium') : t('All processes')}</option>
            {processes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </CFormSelect>
        </CCol>
        <CCol xs="auto">
          <TableSearchInput key={searchKey} value={search} onSearch={withPageReset(setSearch)} placeholder={t('Search by text...')} />
        </CCol>
        <CCol className="d-flex justify-content-end">
          <ResetFiltersButton
            active={Boolean(processId) || Boolean(search)}
            onClick={() => {
              setPage(1)
              setProcessId('')
              setSearch('')
              setSearchKey((k) => k + 1)
            }}
          />
        </CCol>
      </CRow>
      {error && <CAlert color="danger">{error}</CAlert>}
      {loading ? (
        <div className="text-center py-4">
          <CSpinner color="primary" />
        </div>
      ) : items.length === 0 ? (
        <CAlert color="info">{t('Nothing here.')}</CAlert>
      ) : (
        <CTable small hover responsive className="align-middle mb-0">
          <CTableHead>
            <CTableRow>
              <CTableHeaderCell>{t('Time')}</CTableHeaderCell>
              <CTableHeaderCell className={WIDE_ONLY}>{t('Process')}</CTableHeaderCell>
              <CTableHeaderCell>{t('Message')}</CTableHeaderCell>
              <CTableHeaderCell className="text-end">
                <span className={WIDE_ONLY_INLINE}>{t('Read')}</span>
              </CTableHeaderCell>
            </CTableRow>
          </CTableHead>
          <CTableBody>
            {items.map((item) => (
              <CTableRow key={item.id}>
                <CTableDataCell className="text-body-secondary small text-nowrap">
                  <SmartDateTime iso={item.created_at} />
                </CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, 'text-nowrap')}>{item.process_name}</CTableDataCell>
                <CTableDataCell className={`text-break text-${WEM_TYPE_META[item.type]?.color ?? 'body'}`}>
                  {messageText(item)}
                  {/* a phone: the process under the message - no column of its own */}
                  <div className={cx(NARROW_ONLY, 'small text-body-secondary')}>{item.process_name}</div>
                </CTableDataCell>
                <CTableDataCell className="text-end">
                  {item.hidden ? (
                    item.hidden_by_user && <ReadByAvatar user={item.hidden_by_user} at={item.hidden_at} />
                  ) : (
                    <IconButton icon={cilX} size="sm" center title={t('Mark as read')} onClick={() => dismiss(item.id)} ariaLabel={t('Mark as read')} />
                  )}
                </CTableDataCell>
              </CTableRow>
            ))}
          </CTableBody>
        </CTable>
      )}
      <TablePagination
        page={page}
        pageSize={pageSize}
        totalItems={total}
        onPageChange={setPage}
        onPageSizeChange={withPageReset(setPageSize)}
      />
    </div>
  )
}

export default LogsTab

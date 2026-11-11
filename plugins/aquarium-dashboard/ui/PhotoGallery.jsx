import React, { useEffect, useState } from 'react'
import {
  CBadge,
  CFormInput,
  CFormSelect,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
  CSpinner,
} from '@coreui/react'
import FileUploadButton from 'src/components/files/FileUploadButton'
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import TablePagination from 'src/components/table/TablePagination'
import TableSearchInput from 'src/components/table/TableSearchInput'
import { useServerPaginatedList } from 'src/hooks/useServerPaginatedList'
import { formatSmartDateTime, smartDateTimeParts } from 'src/utils/format'
import AuthorAvatar, { authorOf } from '../../aquarium/ui/AuthorAvatar'
import ConfirmDeleteButton from '../../aquarium-light-control/ui/ConfirmDeleteButton'
import { photoUrl, photosApi } from './photosApi'
import PhotoViewer from './PhotoViewer'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The aquarium's photo gallery (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5) -
// the content of the photo block's popup: every photo of the aquarium,
// newest first, with search (by name) and a source filter. A row: the
// thumbnail, its name, when it was added, who added it, and its actions
// (delete, the standard expand toggle). The expanded row (2026-10-16):
// the photo in a medium size and its details - the name (edited there),
// the file, the size, the AI analysis - side by side on a wide screen,
// one under the other on a narrow one. A click on a photo opens it as
// large as the screen, with zoom (PhotoViewer). Photos are uploaded here
// by a person or added automatically (a camera, later); each has its own
// record (migrations/030) with free JSON data: `file` (the upload), `ai`
// (its analysis).
// A narrow screen (the user, 2026-11-11 - the actions were off the screen): a smaller thumbnail, the date
// in digits, no Author column (the expanded row names the author) - the actions always in view.

const SOURCES = [
  ['', t('All sources')],
  ['upload', t('Uploaded')],
  ['camera', t('Camera')],
]
const IMAGE_TYPES = 'image/jpeg,image/png,image/webp'
const THUMB = { objectFit: 'cover', borderRadius: '0.25rem', cursor: 'zoom-in', display: 'block' }
// the thumbnail's size and the narrow layout (below md - a phone, a tablet's narrow popup)
const NARROW_CSS = `
  .aq-photo-thumb { width: 3.5rem; height: 2.5rem; }
  .aq-photo-thumb-col { width: 4rem; }
  @media (min-width: 768px) {
    .aq-photo-thumb { width: 6rem; height: 4rem; }
    .aq-photo-thumb-col { width: 7rem; }
  }
`
const MEDIUM = { width: '100%', maxHeight: '22rem', objectFit: 'contain', borderRadius: '0.375rem', cursor: 'zoom-in', display: 'block' }

// The AI analysis shown until a photo has its own (`data.ai`) - a static
// sample of what an analysis will tell (until the AI Analyzer is attached -
// the next development section; not the demo package's).
const SAMPLE_ANALYSIS = {
  sample: true,
  summary: t('Healthy planted tank, clear water, light algae on the front glass.'),
  items: [
    [t('Water clarity'), 'clear'],
    [t('Plants'), t('healthy, dense growth in the background')],
    [t('Algae'), t('low - green spots on the glass')],
    [t('Fish'), t('14 counted, behaviour normal')],
    [t('Substrate'), t('clean, no debris')],
  ],
  advice: [t('Clean the front glass'), t('Trim the background stems within a week')],
}

const sizeText = (bytes) =>
  typeof bytes !== 'number' ? null : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`

// The name, saved when the field is left or Enter pressed.
const NameField = ({ photo, onSave }) => {
  const [text, setText] = useState(photo.title)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setText(photo.title), [photo.title])
  const save = () => {
    if (text.trim() !== photo.title) onSave(photo, text.trim())
  }
  return (
    <CFormInput
      value={text}
      placeholder={t('Untitled')}
      title={t('Photo name - edit to rename it')}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

const Detail = ({ label, children }) => (
  <div className="d-flex gap-3 py-1 border-bottom">
    <span className="text-body-secondary flex-shrink-0" style={{ width: '7rem' }}>
      {label}
    </span>
    <span className="text-break">{children}</span>
  </div>
)

// The expanded row: the photo (medium) and its details.
const PhotoDetails = ({ photo, onOpen, onRename }) => {
  const [pixels, setPixels] = useState(null)
  const ai = photo.data?.ai ?? SAMPLE_ANALYSIS
  return (
    <div className="d-flex flex-column flex-lg-row gap-3 p-2">
      <div className="flex-shrink-0" style={{ flexBasis: '45%' }}>
        <img src={photoUrl(photo, 'preview')} alt={photo.title} style={MEDIUM} title={t('Open the photo')} onClick={onOpen} />
        {/* the original's own size (the preview is smaller) */}
        <img
          src={photoUrl(photo)}
          alt=""
          className="d-none"
          onLoad={(e) => setPixels(`${e.currentTarget.naturalWidth} x ${e.currentTarget.naturalHeight}`)}
        />
      </div>
      <div className="flex-grow-1 d-flex flex-column gap-2" style={{ minWidth: 0 }}>
        <NameField photo={photo} onSave={onRename} />
        <div className="small">
          <Detail label={t('Added')}>{formatSmartDateTime(photo.created_at)}</Detail>
          <Detail label={t('By')}>
            <AuthorCell photo={photo} />
          </Detail>
          <Detail label={t('Source')}>{photo.source === 'camera' ? t('Camera') : t('Uploaded')}</Detail>
          {photo.data?.file?.name && <Detail label={t('File')}>{photo.data.file.name}</Detail>}
          {(pixels || photo.data?.file?.sizeBytes) && (
            <Detail label={t('Size')}>{[pixels, sizeText(photo.data?.file?.sizeBytes)].filter(Boolean).join(', ')}</Detail>
          )}
        </div>
        <div className="border rounded p-2 small">
          <div className="d-flex align-items-center gap-2 mb-1">
            <span className="fw-semibold">{t('AI analysis')}</span>
            {ai.sample && (
              <CBadge color="secondary" title={t('A static sample - the photo is not analysed yet')}>
                {t('sample')}
              </CBadge>
            )}
          </div>
          {ai.summary && <div className="mb-2">{ai.summary}</div>}
          {(ai.items ?? []).map(([label, value]) => (
            <Detail key={label} label={label}>
              {value}
            </Detail>
          ))}
          {ai.advice?.length > 0 && (
            <div className="mt-2">
              <div className="text-body-secondary">{t('Advice')}</div>
              <ul className="mb-0 ps-3">
                {ai.advice.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

const AuthorCell = ({ photo }) => {
  if (photo.source === 'camera') return <span className="text-body-secondary">{t('Camera')}</span>
  const user = authorOf(photo)
  return (
    <span className="d-inline-flex align-items-center gap-2">
      <AuthorAvatar user={user} />
      <span className="text-truncate">{user ? (user.display_name ?? user.username) : t('Unknown user')}</span>
    </span>
  )
}

// `onChanged` - a photo was added, renamed or deleted (the photo block
// reloads its newest photo).
const PhotoGallery = ({ aquariumNodeId, onChanged }) => {
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('')
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(null)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)
  const view = (photo) =>
    setOpen({ src: photoUrl(photo), title: `${photo.title || t('Untitled')} - ${formatSmartDateTime(photo.created_at)}` })
  const list = useServerPaginatedList(
    (page, pageSize) => photosApi.list(aquariumNodeId, { search, source, offset: (page - 1) * pageSize, limit: pageSize }),
    [aquariumNodeId, search, source],
    { pageSize: 10 },
  )
  const run = async (action) => {
    setError(null)
    try {
      await action()
      list.reload()
      onChanged()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div>
      <style>{NARROW_CSS}</style>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div style={{ width: '16rem' }}>
          <TableSearchInput value={search} onSearch={setSearch} placeholder={t('Search by name...')} />
        </div>
        <CFormSelect
          size="sm"
          style={{ width: 'auto' }}
          value={source}
          title={t('Show photos from one source only')}
          onChange={(e) => setSource(e.target.value)}
        >
          {SOURCES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </CFormSelect>
        <div className="ms-auto" title={t('Add a photo of this aquarium (JPEG, PNG or WebP)')}>
          <FileUploadButton accept={IMAGE_TYPES} label={t('Add photo')} onFile={(file) => run(() => photosApi.upload(aquariumNodeId, file))} />
        </div>
      </div>
      {(error || list.error) && <div className="text-danger small mb-2">{error || list.error}</div>}
      <CTable small align="middle" className="mb-0 table-no-last-border">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell className="aq-photo-thumb-col">{t('Photo')}</CTableHeaderCell>
            <CTableHeaderCell>{t('Name')}</CTableHeaderCell>
            <CTableHeaderCell className="text-nowrap">{t('Added')}</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '14rem' }} className="d-none d-md-table-cell">
              {t('Author')}
            </CTableHeaderCell>
            <CTableHeaderCell style={{ width: '1%' }} className="text-end">
              {t('Actions')}
            </CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {list.items.length === 0 && (
            <CTableRow>
              <CTableDataCell colSpan={5} className="text-body-secondary text-center py-4">
                {list.loading ? (
                  <CSpinner size="sm" />
                ) : search || source ? (
                  t('No photos match the filter')
                ) : (
                  t('No photos yet - add the first one')
                )}
              </CTableDataCell>
            </CTableRow>
          )}
          {list.items.map((photo) => (
            <React.Fragment key={photo.id}>
              <CTableRow>
                <CTableDataCell className={isExpanded(photo.id) ? 'border-bottom-0' : undefined}>
                  <img
                    src={photoUrl(photo, 'preview')}
                    alt=""
                    loading="lazy"
                    className="aq-photo-thumb"
                    style={THUMB}
                    title={t('Open the photo')}
                    onClick={() => view(photo)}
                  />
                </CTableDataCell>
                <CTableDataCell
                  style={{ overflowWrap: 'anywhere', hyphens: 'auto' }}
                  className={isExpanded(photo.id) ? 'border-bottom-0' : undefined}
                >
                  {photo.title || <span className="text-body-secondary">{t('Untitled')}</span>}
                </CTableDataCell>
                <CTableDataCell className={isExpanded(photo.id) ? 'border-bottom-0' : undefined}>
                  <span className="d-none d-md-inline text-nowrap">{formatSmartDateTime(photo.created_at)}</span>
                  {/* narrow: the day over the time */}
                  <span className="d-md-none small text-nowrap">
                    {smartDateTimeParts(photo.created_at, { numeric: true }).map((part) => (
                      <span key={part} className="d-block">
                        {part}
                      </span>
                    ))}
                  </span>
                </CTableDataCell>
                <CTableDataCell className={`d-none d-md-table-cell${isExpanded(photo.id) ? ' border-bottom-0' : ''}`}>
                  <AuthorCell photo={photo} />
                </CTableDataCell>
                <CTableDataCell className={`text-end text-nowrap${isExpanded(photo.id) ? ' border-bottom-0' : ''}`}>
                  <span className="d-inline-flex gap-1">
                    <ConfirmDeleteButton
                      title={t('Delete the photo')}
                      itemLabel={photo.title || t('this photo')}
                      onConfirm={() => run(() => photosApi.remove(photo.id))}
                    />
                    <ExpandToggleButton expanded={isExpanded(photo.id)} onClick={() => toggleOne(photo.id)} />
                  </span>
                </CTableDataCell>
              </CTableRow>
              {isExpanded(photo.id) && (
                <CTableRow>
                  <CTableDataCell colSpan={5} className="p-0">
                    <PhotoDetails
                      photo={photo}
                      onOpen={() => view(photo)}
                      onRename={(p, title) => run(() => photosApi.rename(p.id, title))}
                    />
                  </CTableDataCell>
                </CTableRow>
              )}
            </React.Fragment>
          ))}
        </CTableBody>
      </CTable>
      <TablePagination
        page={list.page}
        pageSize={list.pageSize}
        totalItems={list.total}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
      />

      <PhotoViewer photo={open} onClose={() => setOpen(null)} />
    </div>
  )
}

export default PhotoGallery

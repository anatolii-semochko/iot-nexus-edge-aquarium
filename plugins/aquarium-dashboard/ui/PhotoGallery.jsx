import React, { useEffect, useState } from 'react'
import {
  CAvatar,
  CFormInput,
  CFormSelect,
  CModal,
  CModalBody,
  CModalHeader,
  CModalTitle,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
  CSpinner,
} from '@coreui/react'
import { cilZoom } from '@coreui/icons'
import FileUploadButton from 'src/components/files/FileUploadButton'
import IconButton from 'src/components/IconButton'
import TablePagination from 'src/components/table/TablePagination'
import TableSearchInput from 'src/components/table/TableSearchInput'
import { useServerPaginatedList } from 'src/hooks/useServerPaginatedList'
import { formatSmartDateTime, userInitials } from 'src/utils/format'
import ConfirmDeleteButton from '../../aquarium-light-control/ui/ConfirmDeleteButton'
import { photoUrl, photosApi } from './photosApi'

// The aquarium's photo gallery (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5) -
// the content of the photo block's popup: every photo of the aquarium,
// newest first, with search (by name) and a source filter. A row: the
// thumbnail (opens the photo), its name (edited in place), when it was
// added, who added it, and its actions. Photos are uploaded here by a
// person or added automatically (a camera, later); each has its own
// record (migrations/030) with free JSON data, e.g. its AI analysis.

const SOURCES = [
  ['', 'All sources'],
  ['upload', 'Uploaded'],
  ['camera', 'Camera'],
]
const IMAGE_TYPES = 'image/jpeg,image/png,image/webp'
const THUMB = { width: '6rem', height: '4rem', objectFit: 'cover', borderRadius: '0.25rem', cursor: 'pointer', display: 'block' }

// The name, saved when the field is left or Enter pressed.
const NameCell = ({ photo, onSave }) => {
  const [text, setText] = useState(photo.title)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setText(photo.title), [photo.title])
  const save = () => {
    if (text.trim() !== photo.title) onSave(photo, text.trim())
  }
  return (
    <CFormInput
      size="sm"
      value={text}
      placeholder="Untitled"
      title="Photo name - edit to rename it"
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

const AuthorCell = ({ photo }) => {
  if (photo.source === 'camera') return <span className="text-body-secondary">Camera</span>
  const user = photo.author_user_id ? { username: photo.author_username, display_name: photo.author_display_name } : null
  const name = user ? (user.display_name ?? user.username) : 'Unknown user'
  return (
    <span className="d-inline-flex align-items-center gap-2" title={name}>
      {photo.author_avatar_path ? (
        <CAvatar src={`/api/uploads/avatars/${photo.author_avatar_path}`} size="sm" />
      ) : (
        <CAvatar color="secondary" textColor="white" size="sm">
          {user ? userInitials(user) : '?'}
        </CAvatar>
      )}
      <span className="text-truncate">{name}</span>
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
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div style={{ width: '16rem' }}>
          <TableSearchInput value={search} onSearch={setSearch} placeholder="Search by name..." />
        </div>
        <CFormSelect
          size="sm"
          style={{ width: 'auto' }}
          value={source}
          title="Show photos from one source only"
          onChange={(e) => setSource(e.target.value)}
        >
          {SOURCES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </CFormSelect>
        <div className="ms-auto" title="Add a photo of this aquarium (JPEG, PNG or WebP)">
          <FileUploadButton accept={IMAGE_TYPES} label="Add photo" onFile={(file) => run(() => photosApi.upload(aquariumNodeId, file))} />
        </div>
      </div>
      {(error || list.error) && <div className="text-danger small mb-2">{error || list.error}</div>}
      <CTable small align="middle" className="mb-0 table-no-last-border">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell style={{ width: '7rem' }}>Photo</CTableHeaderCell>
            <CTableHeaderCell>Name</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '12rem' }}>Added</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '14rem' }}>Author</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '6rem' }} className="text-end">
              Actions
            </CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {list.items.length === 0 && (
            <CTableRow>
              <CTableDataCell colSpan={5} className="text-body-secondary text-center py-4">
                {list.loading ? <CSpinner size="sm" /> : search || source ? 'No photos match the filter' : 'No photos yet - add the first one'}
              </CTableDataCell>
            </CTableRow>
          )}
          {list.items.map((photo) => (
            <CTableRow key={photo.id}>
              <CTableDataCell>
                <img src={photoUrl(photo, 'preview')} alt="" loading="lazy" style={THUMB} title="Open the photo" onClick={() => setOpen(photo)} />
              </CTableDataCell>
              <CTableDataCell>
                <NameCell photo={photo} onSave={(p, title) => run(() => photosApi.rename(p.id, title))} />
              </CTableDataCell>
              <CTableDataCell className="text-nowrap">{formatSmartDateTime(photo.created_at)}</CTableDataCell>
              <CTableDataCell>
                <AuthorCell photo={photo} />
              </CTableDataCell>
              <CTableDataCell className="text-end text-nowrap">
                <span className="d-inline-flex gap-1">
                  <IconButton icon={cilZoom} size="sm" center title="Open the photo" ariaLabel="Open the photo" onClick={() => setOpen(photo)} />
                  <ConfirmDeleteButton
                    title="Delete the photo"
                    itemLabel={photo.title || 'this photo'}
                    onConfirm={() => run(() => photosApi.remove(photo.id))}
                  />
                </span>
              </CTableDataCell>
            </CTableRow>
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

      <CModal visible={Boolean(open)} onClose={() => setOpen(null)} size="xl" alignment="center">
        <CModalHeader>
          <CModalTitle>{open ? `${open.title || 'Untitled'} - ${formatSmartDateTime(open.created_at)}` : ''}</CModalTitle>
        </CModalHeader>
        <CModalBody>{open && <img src={photoUrl(open)} alt={open.title} style={{ width: '100%', borderRadius: '0.25rem' }} />}</CModalBody>
      </CModal>
    </div>
  )
}

export default PhotoGallery

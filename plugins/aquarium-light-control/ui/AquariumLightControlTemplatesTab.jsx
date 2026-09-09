import React, { useEffect, useState } from 'react'
import {
  CAlert,
  CButton,
  CFormInput,
  CFormRange,
  CFormTextarea,
  CSpinner,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { request } from 'src/api/client'
import NumericStepper from 'src/views/devices/NumericStepper'
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import AquariumLightProfilePreview from './AquariumLightProfilePreview'

const emptyDraft = (mainChannels) => ({
  name: '',
  icon: '',
  description: '',
  basePowerWatts: 0,
  channelSpectrum: mainChannels.map(() => 0),
})

const draftFromRow = (t, mainChannels) => ({
  name: t.name,
  icon: t.icon ?? '',
  description: t.description ?? '',
  basePowerWatts: t.base_power_watts,
  channelSpectrum: mainChannels.map((_, i) => t.channel_spectrum?.[i] ?? 0),
})

// "Light Profiles" tab (renamed from "Templates" 2026-09-01, Node
// Aquarium Light.txt's original item 3; table-with-expandable-rows
// redesign 2026-09-04, matching Nodes/Devices/Processes' own convention -
// `src/components/table/ExpandToggleButton.jsx` + `src/hooks/
// useExpandableRows.js`, both generic core primitives, not duplicated
// here). Each row can be independently expanded into its own inline
// editor - `drafts` (keyed by id) holds every currently-open row's own
// local edits, seeded from the confirmed record the moment a row
// expands, so more than one profile can be mid-edit at once without
// them clobbering each other. `icon`/`description` are both free-text,
// optional (nullable) - purely decorative, no meaning to the process
// itself. The 8 spectrum sliders' own NAME/COLOR come from
// `process.config.mainChannels` (this process instance's own channel
// setup), not stored per-profile - a profile only owns the numbers.
const AquariumLightControlTemplatesTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const [templates, setTemplates] = useState(null)
  const [programs, setPrograms] = useState(null)
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)

  const reload = () =>
    request('/light-templates')
      .then(setTemplates)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request('/light-programs').then(setPrograms)
  }, [])

  // "Delete-кнопка просто disabled з тултипом (чому)" (AGENTS_TO_DO.md
  // delete-protection Q&A) - the API already 409s on all three of these
  // (api.ts's own guards), this is the proactive UI half.
  const deleteBlockReason = (t) => {
    if (t.is_default) return 'Cannot delete the default profile - set a different default first'
    if (templates.length <= 1) return 'Cannot delete the last remaining profile'
    const usedBy = programs?.find((p) => p.periods.some((period) => period.lightProfileId === t.id))
    if (usedBy) return `Used by Program "${usedBy.name}" - remove it from that period first`
    return null
  }

  const startNew = () => {
    setCreating(true)
    setDrafts((d) => ({ ...d, new: emptyDraft(mainChannels) }))
    setExpandedIds((ids) => [...ids, 'new'])
  }

  const cancelNew = () => {
    setCreating(false)
    setExpandedIds((ids) => ids.filter((id) => id !== 'new'))
  }

  const toggleRow = (t) => {
    if (!isExpanded(t.id)) {
      setDrafts((d) => ({ ...d, [t.id]: draftFromRow(t, mainChannels) }))
    }
    toggleOne(t.id)
  }

  const updateDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  const save = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      if (id === 'new') {
        await request('/light-templates', { method: 'POST', body: JSON.stringify(drafts.new) })
        cancelNew()
      } else {
        await request(`/light-templates/${id}`, { method: 'PATCH', body: JSON.stringify(drafts[id]) })
        toggleOne(id)
      }
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      await request(`/light-templates/${id}`, { method: 'DELETE' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const setDefault = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      await request(`/light-templates/${id}/set-default`, { method: 'POST' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  if (!templates || !programs) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
    return (
      <div className="p-3">
        <div className="mb-2 d-flex gap-2">
          <div className="flex-grow-1">
            <div className="text-body-secondary small">Name</div>
            <CFormInput size="sm" value={draft.name} onChange={(e) => updateDraft(id, { name: e.target.value })} />
          </div>
          <div>
            <div className="text-body-secondary small">Icon</div>
            <CFormInput
              size="sm"
              style={{ width: '4rem' }}
              value={draft.icon}
              placeholder="-"
              onChange={(e) => updateDraft(id, { icon: e.target.value })}
            />
          </div>
        </div>
        <div className="mb-2">
          <div className="text-body-secondary small">Description</div>
          <CFormTextarea
            size="sm"
            rows={2}
            value={draft.description}
            onChange={(e) => updateDraft(id, { description: e.target.value })}
          />
        </div>
        <div className="mb-3">
          <div className="text-body-secondary small">Base power</div>
          <NumericStepper
            value={draft.basePowerWatts}
            step={0.5}
            min={0}
            editable
            onCommit={(v) => updateDraft(id, { basePowerWatts: v })}
          />
        </div>
        {mainChannels.map((channel, i) => (
          <div key={i} className="mb-2">
            <div className="d-flex justify-content-between">
              <span className="small" style={{ color: channel.color || undefined }}>
                {channel.name || `Channel ${i + 1}`}
              </span>
              <span className="text-body-secondary small">{draft.channelSpectrum[i]}%</span>
            </div>
            <CFormRange
              min={0}
              max={100}
              value={draft.channelSpectrum[i]}
              onChange={(e) => {
                const next = [...draft.channelSpectrum]
                next[i] = Number(e.target.value)
                updateDraft(id, { channelSpectrum: next })
              }}
            />
          </div>
        ))}
        <div className="d-flex gap-2 mt-3">
          <CButton size="sm" color="success" disabled={busyId === id} onClick={() => save(id)}>
            Save
          </CButton>
          <CButton
            size="sm"
            variant="outline"
            color="secondary"
            disabled={busyId === id}
            onClick={() => (id === 'new' ? cancelNew() : toggleOne(id))}
          >
            Cancel
          </CButton>
          {id !== 'new' && (
            <CButton
              size="sm"
              variant="outline"
              color="secondary"
              disabled={busyId === id}
              onClick={() => setDefault(id)}
            >
              Set default
            </CButton>
          )}
        </div>
      </div>
    )
  }

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <div className="mb-2 d-flex justify-content-end">
        <CButton size="sm" variant="outline" color="secondary" disabled={creating} onClick={startNew}>
          Add profile
        </CButton>
      </div>
      <CTable responsive className="table-no-last-border">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell>Icon</CTableHeaderCell>
            <CTableHeaderCell>Name</CTableHeaderCell>
            <CTableHeaderCell>Description</CTableHeaderCell>
            <CTableHeaderCell>Preview</CTableHeaderCell>
            <CTableHeaderCell>Info</CTableHeaderCell>
            <CTableHeaderCell className="text-end">Actions</CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {creating && (
            <React.Fragment key="new">
              <CTableRow active>
                <CTableDataCell colSpan={6} className="text-body-secondary small">
                  New profile
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={6} className="p-0">
                  {renderEditor('new')}
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {templates.map((t) => (
            <React.Fragment key={t.id}>
              <CTableRow>
                <CTableDataCell style={{ fontSize: '1.1rem' }}>{t.icon}</CTableDataCell>
                <CTableDataCell>
                  {t.name}
                  {t.is_default && <span className="text-body-secondary small ms-2">(default)</span>}
                </CTableDataCell>
                <CTableDataCell>
                  <div
                    style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={t.description || ''}
                  >
                    {t.description}
                  </div>
                </CTableDataCell>
                <CTableDataCell>
                  <AquariumLightProfilePreview profile={t} mainChannels={mainChannels} />
                </CTableDataCell>
                <CTableDataCell>{t.base_power_watts.toFixed(1)}W</CTableDataCell>
                <CTableDataCell className="text-end">
                  <div className="d-flex justify-content-end gap-1">
                    <ConfirmDeleteButton
                      itemLabel={t.name}
                      disabled={busyId === t.id || Boolean(deleteBlockReason(t))}
                      title={deleteBlockReason(t) ?? undefined}
                      onConfirm={() => remove(t.id)}
                    />
                    <ExpandToggleButton expanded={isExpanded(t.id)} onClick={() => toggleRow(t)} />
                  </div>
                </CTableDataCell>
              </CTableRow>
              {isExpanded(t.id) && (
                <CTableRow>
                  <CTableDataCell colSpan={6} className="p-0">
                    {renderEditor(t.id)}
                  </CTableDataCell>
                </CTableRow>
              )}
            </React.Fragment>
          ))}
        </CTableBody>
      </CTable>
    </div>
  )
}

export default AquariumLightControlTemplatesTab

import React, { useEffect, useState } from 'react'
import {
  CAlert,
  CButton,
  CCol,
  CFormInput,
  CFormRange,
  CListGroup,
  CListGroupItem,
  CRow,
  CSpinner,
} from '@coreui/react'
import { request } from 'src/api/client'
import NumericStepper from 'src/views/devices/NumericStepper'

// "Light Profiles" tab (renamed from "Templates" 2026-09-01, Node
// Aquarium Light.txt's original item 3) - CRUD, one default (never
// deletable, others always deletable as long as it isn't the last one -
// both guarded server-side, this project's own plugins/aquarium-light-
// control/api.ts). `icon` is a free-text, optional field (emoji or short
// glyph, nullable) - purely decorative, no meaning to the process itself.
// Calls `request()` directly (nexus-edge core's own
// `api` object has no light-template methods - this is this project's
// own private route, not a shared one). The 8 linear
// sliders are the main channels' own spectrum ratios (0-100%) - channel
// NAME/COLOR come from `process.config.mainChannels` (this process
// instance's own channel setup, edited in ProcessSettingsModal's own
// extra section), not stored per-template - a template only owns the
// numbers.
const AquariumLightControlTemplatesTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const [templates, setTemplates] = useState(null)
  const [programs, setPrograms] = useState(null)
  const [error, setError] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)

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
  // (api.ts's own guards), this is the proactive UI half: figure out
  // and show WHY before the user even clicks, instead of a reactive
  // error after a failed attempt.
  const deleteBlockReason = (t) => {
    if (t.is_default) return "Cannot delete the default profile - set a different default first"
    if (templates.length <= 1) return "Cannot delete the last remaining profile"
    const usedBy = programs?.find((p) => p.periods.some((period) => period.lightProfileId === t.id))
    if (usedBy) return `Used by Program "${usedBy.name}" - remove it from that period first`
    return null
  }

  const startEdit = (template) => {
    setEditingId(template.id)
    setDraft({
      name: template.name,
      icon: template.icon ?? '',
      basePowerWatts: template.base_power_watts,
      channelSpectrum: mainChannels.map((_, i) => template.channel_spectrum?.[i] ?? 0),
    })
  }

  const startNew = () => {
    setEditingId('new')
    setDraft({
      name: '',
      icon: '',
      basePowerWatts: 0,
      channelSpectrum: mainChannels.map(() => 0),
    })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setDraft(null)
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      if (editingId === 'new') {
        await request('/light-templates', { method: 'POST', body: JSON.stringify(draft) })
      } else {
        await request(`/light-templates/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(draft),
        })
      }
      cancelEdit()
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id) => {
    setBusy(true)
    setError(null)
    try {
      await request(`/light-templates/${id}`, { method: 'DELETE' })
      if (editingId === id) cancelEdit()
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const setDefault = async (id) => {
    setBusy(true)
    setError(null)
    try {
      await request(`/light-templates/${id}/set-default`, { method: 'POST' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (!templates || !programs) return <CSpinner size="sm" />

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CRow>
        <CCol md={5}>
          <CListGroup>
            {templates.map((t) => (
              <CListGroupItem
                key={t.id}
                className="d-flex justify-content-between align-items-center"
                active={editingId === t.id}
                component="button"
                onClick={() => startEdit(t)}
              >
                <span>
                  {t.icon && <span className="me-2">{t.icon}</span>}
                  {t.name}
                  {t.is_default && (
                    <span className="text-body-secondary small ms-2">(default)</span>
                  )}
                </span>
                <span className="text-body-secondary small">{t.base_power_watts.toFixed(1)}W</span>
              </CListGroupItem>
            ))}
          </CListGroup>
          <CButton
            size="sm"
            variant="outline"
            color="secondary"
            className="mt-2"
            onClick={startNew}
          >
            Add template
          </CButton>
        </CCol>
        <CCol md={7}>
          {draft && (
            <div>
              <div className="mb-2 d-flex gap-2">
                <div className="flex-grow-1">
                  <div className="text-body-secondary small">Name</div>
                  <CFormInput
                    size="sm"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div>
                  <div className="text-body-secondary small">Icon</div>
                  <CFormInput
                    size="sm"
                    style={{ width: '4rem' }}
                    value={draft.icon}
                    placeholder="-"
                    onChange={(e) => setDraft({ ...draft, icon: e.target.value })}
                  />
                </div>
              </div>
              <div className="mb-3">
                <div className="text-body-secondary small">Base power</div>
                <NumericStepper
                  value={draft.basePowerWatts}
                  step={0.5}
                  min={0}
                  editable
                  onCommit={(v) => setDraft({ ...draft, basePowerWatts: v })}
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
                      setDraft({ ...draft, channelSpectrum: next })
                    }}
                  />
                </div>
              ))}
              <div className="d-flex gap-2 mt-3">
                <CButton size="sm" color="success" disabled={busy} onClick={save}>
                  Save
                </CButton>
                <CButton
                  size="sm"
                  variant="outline"
                  color="secondary"
                  disabled={busy}
                  onClick={cancelEdit}
                >
                  Cancel
                </CButton>
                {editingId !== 'new' && (
                  <>
                    <CButton
                      size="sm"
                      variant="outline"
                      color="secondary"
                      disabled={busy}
                      onClick={() => setDefault(editingId)}
                    >
                      Set default
                    </CButton>
                    <CButton
                      size="sm"
                      variant="outline"
                      color="danger"
                      disabled={busy || Boolean(deleteBlockReason(templates.find((t) => t.id === editingId)))}
                      title={deleteBlockReason(templates.find((t) => t.id === editingId)) ?? undefined}
                      onClick={() => remove(editingId)}
                    >
                      Delete
                    </CButton>
                  </>
                )}
              </div>
            </div>
          )}
        </CCol>
      </CRow>
    </div>
  )
}

export default AquariumLightControlTemplatesTab

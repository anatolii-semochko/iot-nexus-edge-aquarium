import React from 'react'
import { CButton, CCard, CCardBody, CFormLabel, CInputGroup, CInputGroupText, CSpinner } from '@coreui/react'
import GroupTitle from '../GroupTitle'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The building blocks of the dashboard's form tabs (Service -> Profile;
// AGENTS_TO_DO.md 2026-10-11) - one look for all of
// them: a group is a card (like the Devices tab's) titled with
// GroupTitle, its fields stacked with one even gap.

export const FormCard = ({ title, note, children }) => (
  <CCard className="shadow-sm">
    <CCardBody className="p-3 d-flex flex-column gap-3">
      <div>
        <GroupTitle>{title}</GroupTitle>
        {note && <div className="form-text mt-1">{note}</div>}
      </div>
      {children}
    </CCardBody>
  </CCard>
)

export const Field = ({ label, children, hint }) => (
  <div>
    {label && <CFormLabel className="small fw-semibold mb-1">{label}</CFormLabel>}
    {children}
    {hint && <div className="form-text">{hint}</div>}
  </div>
)

export const Unit = ({ unit, children }) => (
  <CInputGroup>
    {children}
    <CInputGroupText>{unit}</CInputGroupText>
  </CInputGroup>
)

// The tab's one Save button - on the right, like every form action in
// the project; its result and `children` (e.g. who changed it last) to
// its left, `actions` (more buttons) right before it.
export const SaveRow = ({ busy, onSave, title, saved, children, actions }) => (
  <div className="d-flex align-items-center justify-content-end gap-3 mt-3">
    {children}
    {saved && <span className="small text-success">{t('Saved')}</span>}
    {actions}
    <CButton color="primary" disabled={busy} onClick={onSave} title={title}>
      {busy ? <CSpinner size="sm" /> : t('Save')}
    </CButton>
  </div>
)

export const numOrNull = (text) => (text === '' || text === null || text === undefined ? null : Number(text))

import React from 'react'
import { CModal, CModalBody, CModalHeader, CModalTitle, CTab, CTabList, CTabs } from '@coreui/react'

// The dashboard's popups (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5): as
// wide and as tall as the page (minus the modal margins). With `tabs`
// ([{key, label}]) a tab strip above the content; the open tab is the
// caller's (remembered by the dashboard). The content is the caller's
// `children` - a function of the open tab when there are tabs - mounted
// only while the popup is open (no fetching behind a closed one).
const DashboardModal = ({ visible, onClose, title, tabs, tab, onTabChange, children }) => {
  const active = tabs && (tabs.some((t) => t.key === tab) ? tab : tabs[0].key)
  return (
    <CModal visible={visible} onClose={onClose} scrollable className="aquarium-dashboard-modal">
      <style>{`
        .aquarium-dashboard-modal .modal-dialog {
          max-width: calc(100vw - 2 * var(--cui-modal-margin));
          height: calc(100vh - 2 * var(--cui-modal-margin));
        }
        .aquarium-dashboard-modal .modal-content { height: 100%; }
      `}</style>
      <CModalHeader>
        <CModalTitle>{title}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {tabs && (
          <CTabs activeItemKey={active} onChange={onTabChange}>
            <CTabList variant="tabs" className="mb-3">
              {tabs.map((t) => (
                <CTab key={t.key} itemKey={t.key}>
                  {t.label}
                </CTab>
              ))}
            </CTabList>
          </CTabs>
        )}
        {visible && (tabs ? children(active) : children)}
      </CModalBody>
    </CModal>
  )
}

export default DashboardModal

import React, { useState } from 'react'
import { CModal, CModalBody, CModalHeader, CModalTitle, CTab, CTabList, CTabs } from '@coreui/react'
import { HelpButton } from 'src/components/help/Help'
import { SubTabsHost } from 'src/components/SubTabs'

// The dashboard's popups (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5): as
// wide and as tall as the page (minus the modal margins). With `tabs`
// ([{key, label}]) a tab strip above the content; the open tab is the
// caller's (remembered by the dashboard). The content is the caller's
// `children` - a function of the open tab when there are tabs - mounted
// only while the popup is open (no fetching behind a closed one).
// `narrow` - one size narrower (Config, 2026-10-12: its forms in one
// column): the extra-large modal width, the full height still.
// `help` - the topic its "?" explains (src/components/help).
// A tab's own sub-tabs (src/components/SubTabs) are drawn right under the
// tab strip, outside the scrolling content (2026-10-15).
const DashboardModal = ({ visible, onClose, title, tabs, tab, onTabChange, narrow, help, children }) => {
  const active = tabs && (tabs.some((t) => t.key === tab) ? tab : tabs[0].key)
  const [subTabs, setSubTabs] = useState(null)
  return (
    <CModal visible={visible} onClose={onClose} scrollable className={`aquarium-dashboard-modal${narrow ? ' is-narrow' : ''}`}>
      <style>{`
        .aquarium-dashboard-modal .modal-dialog {
          max-width: calc(100vw - 2 * var(--cui-modal-margin));
          height: calc(100vh - 2 * var(--cui-modal-margin));
        }
        .aquarium-dashboard-modal.is-narrow .modal-dialog { max-width: min(1140px, calc(100vw - 2 * var(--cui-modal-margin))); }
        .aquarium-dashboard-modal .modal-content { height: 100%; }
        .aquarium-dashboard-modal .modal-body.has-tabs { display: flex; flex-direction: column; overflow: hidden; padding-bottom: 0; }
        .aquarium-dashboard-modal .aq-subtabs-slot { flex: none; }
        .aquarium-dashboard-modal .aq-modal-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; margin: 0 -0.5rem; padding: 0.25rem 0.5rem var(--cui-modal-padding); }
      `}</style>
      <CModalHeader>
        <CModalTitle>{title}</CModalTitle>
        {help && <HelpButton topic={help} className="ms-3" />}
      </CModalHeader>
      {/* with tabs the strip (and the open tab's sub-tabs) stays put and only the content scrolls */}
      <CModalBody className={tabs ? 'has-tabs' : undefined}>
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
        {tabs && <div ref={setSubTabs} className="aq-subtabs-slot" />}
        {visible &&
          (tabs ? (
            <SubTabsHost target={subTabs}>
              <div className="aq-modal-scroll">{children(active)}</div>
            </SubTabsHost>
          ) : (
            children
          ))}
      </CModalBody>
    </CModal>
  )
}

export default DashboardModal

import React, { useEffect } from 'react'
import { CCloseButton, CConditionalPortal } from '@coreui/react'

// A dialog over one of the dashboard's popups (AGENTS_TO_DO.md 2026-10-12 -
// Service -> Control's schedule form). Rendered inside the popup's own
// `.modal` element (`container`): a second CModal would sit outside it,
// and the popup's focus trap would take the focus back from its inputs.
// A dimmed layer over the popup, the dialog centered (its own height, not
// the popup's full-height content rule); Esc or the layer closes it.
const NestedDialog = ({ container, title, onClose, footer, children, width = '34rem' }) => {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      // the popup under it must not close too
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  if (!container) return null
  return (
    <CConditionalPortal portal container={container}>
      <div
        className="d-flex align-items-center justify-content-center p-3"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1,
          background: 'rgba(0, 0, 0, 0.35)',
        }}
        onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      >
        <div
          className="modal-content shadow"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          style={{ width, maxWidth: '100%', maxHeight: '100%', height: 'auto' }}
        >
          <div className="modal-header">
            <h5 className="modal-title">{title}</h5>
            <CCloseButton onClick={onClose} />
          </div>
          <div className="modal-body overflow-auto">{children}</div>
          {footer && <div className="modal-footer">{footer}</div>}
        </div>
      </div>
    </CConditionalPortal>
  )
}

export default NestedDialog

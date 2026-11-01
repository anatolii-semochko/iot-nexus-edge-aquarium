import React from 'react'
import { cilTrash } from '@coreui/icons'
import IconButton from 'src/components/IconButton'
import { useConfirmModal } from 'src/hooks/useConfirmModal'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-control')

// Shared "Delete with confirm" action (AGENTS_TO_DO.md 2026-09-04, the
// table-with-expandable-rows redesign round) - this codebase's own
// generic every-table primitives (IconButton, ExpandToggleButton) had no
// confirm-before-delete pattern yet anywhere in the app; `useConfirmModal`
// (src/hooks) is the new one, built alongside this component so any
// future table can reuse it instead of a bespoke modal per page.
const ConfirmDeleteButton = ({ onConfirm, disabled, title, itemLabel }) => {
  const { confirm, modal } = useConfirmModal()

  const handleClick = async () => {
    const ok = await confirm({
      title: t('Delete?'),
      body: itemLabel ? t('Delete "{{itemLabel}}"? This can\'t be undone.', { itemLabel }) : t('Delete this? This can\'t be undone.'),
      confirmLabel: t('Delete'),
      confirmColor: 'danger',
    })
    if (ok) onConfirm()
  }

  return (
    <>
      <IconButton
        icon={cilTrash}
        size="sm"
        center
        disabled={disabled}
        title={title}
        ariaLabel={itemLabel ? t('Delete {{itemLabel}}', { itemLabel }) : t('Delete')}
        onClick={handleClick}
      />
      {modal}
    </>
  )
}

export default ConfirmDeleteButton

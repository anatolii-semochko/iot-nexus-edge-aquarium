import React from 'react'
import { CAvatar } from '@coreui/react'
import { userInitials, userTitle } from 'src/utils/format'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium')

// Who made a record (AGENTS_TO_DO.md 2026-10-11) - the avatar of its
// author with its role and name as the tooltip, in the first column of the
// aquarium's tables (manual tests, calibrations, gauge settings, photos).
// `user` - { username, display_name, avatar_path, roles } or null (an older
// record, or one made automatically) - see `authorOf`.
const AuthorAvatar = ({ user, emptyTitle = t('Author unknown') }) => {
  if (!user) {
    return (
      <span title={emptyTitle}>
        <CAvatar color="light" textColor="secondary" size="sm">
          -
        </CAvatar>
      </span>
    )
  }
  return (
    <span title={userTitle(user)}>
      {user.avatar_path ? (
        <CAvatar src={`/api/uploads/avatars/${user.avatar_path}`} size="sm" />
      ) : (
        <CAvatar color="secondary" textColor="white" size="sm">
          {userInitials(user)}
        </CAvatar>
      )}
    </span>
  )
}

// The author of a row the aquarium routes return (`author_*` columns).
export const authorOf = (row) =>
  row?.author_username
    ? { username: row.author_username, display_name: row.author_display_name, avatar_path: row.author_avatar_path, roles: row.author_roles ?? [] }
    : null

export default AuthorAvatar

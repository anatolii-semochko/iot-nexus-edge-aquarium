import React, { useEffect, useState } from 'react'
import { photoUrl, photosApi } from './photosApi'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The aquarium's Dashboard avatar "the newest photo" (nexus-edge
// dashboardRegistry.js `avatars`, 2026-10-16): the aquarium's latest photo
// (its preview size) covering the card's picture block; none yet - said.
const PhotoAvatar = ({ process }) => {
  const nodeId = process?.node_id
  const [latest, setLatest] = useState(undefined)
  useEffect(() => {
    if (!nodeId) return undefined
    let cancelled = false
    photosApi
      .latest(nodeId)
      .then((photo) => !cancelled && setLatest(photo))
      .catch(() => !cancelled && setLatest(null))
    return () => {
      cancelled = true
    }
  }, [nodeId])
  if (latest === undefined) return null
  if (!latest)
    return <div className="h-100 d-flex align-items-center justify-content-center small text-body-secondary">{t('No photo yet')}</div>
  return (
    <img
      src={photoUrl(latest, 'preview')}
      alt={latest.title ?? t('The aquarium')}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', borderRadius: '0.375rem' }}
    />
  )
}

export default PhotoAvatar

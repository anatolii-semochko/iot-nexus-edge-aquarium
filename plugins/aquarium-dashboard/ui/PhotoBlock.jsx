import React, { useEffect, useState } from 'react'
import { useDashboardSource } from './dashboardSource'
import { STATE_COLORS } from './panelTheme'
import { photoUrl, photosApi } from './photosApi'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The photo in the cabinet, left of the control panel (AGENTS_TO_DO.md
// 2026-10-11, AQUARIUM V5.png): the aquarium's newest photo, cropped to
// the block's fixed proportions; with no photo yet, a note in the light
// grey of a device that isn't there, offering to add one. A click opens
// the photo gallery (`onOpen`). Without an aquarium - the dashboard source's sample photo (the demo's).
// `reloadToken` - bumped when the gallery changed.

// Width / height of the block (AQUARIUM V5.png: 516 x 228 px).
export const PHOTO_ASPECT = '516 / 228'

const NoPhoto = () => {
  const grey = STATE_COLORS.absent
  return (
    <div className="d-flex flex-column align-items-center justify-content-center text-center h-100 gap-2 px-3" style={{ color: grey }}>
      <svg viewBox="0 0 48 40" width="22%" style={{ maxWidth: '5rem' }} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 12a4 4 0 0 1 4-4h7l3-5h12l3 5h7a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z" />
        <circle cx="24" cy="21" r="8" />
      </svg>
      <div className="fw-semibold" style={{ fontSize: 'clamp(0.9rem, 1.6cqw, 1.4rem)' }}>
        {t('No photo of this aquarium yet')}
      </div>
      <div style={{ fontSize: 'clamp(0.8rem, 1.2cqw, 1.1rem)' }}>{t('Click here to add the first one')}</div>
    </div>
  )
}

// `aquariumNodeId` - null without an aquarium.
const PhotoBlock = ({ aquariumNodeId, reloadToken, onOpen }) => {
  const { samplePhoto } = useDashboardSource()
  const [latest, setLatest] = useState(undefined)
  useEffect(() => {
    if (!aquariumNodeId) return undefined
    let cancelled = false
    photosApi
      .latest(aquariumNodeId)
      .then((photo) => !cancelled && setLatest(photo))
      .catch(() => !cancelled && setLatest(null))
    return () => {
      cancelled = true
    }
  }, [aquariumNodeId, reloadToken])
  const src = !aquariumNodeId ? samplePhoto ?? null : latest ? photoUrl(latest) : null
  return (
    <button
      type="button"
      onClick={onOpen}
      title={src ? t('Aquarium photos - open the gallery: add, rename or delete photos') : t('Aquarium photos - add the first photo of this aquarium')}
      aria-label={t('Aquarium photos')}
      className="d-block w-100 p-0 border-0"
      style={{ aspectRatio: PHOTO_ASPECT, background: 'var(--cui-body-bg)', cursor: 'pointer' }}
    >
      {src ? (
        <img src={src} alt={latest?.title || t('Aquarium')} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      ) : (
        latest === null && <NoPhoto />
      )}
    </button>
  )
}

export default PhotoBlock

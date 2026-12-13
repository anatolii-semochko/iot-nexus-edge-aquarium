import React, { useCallback, useEffect, useRef, useState } from 'react'
import { CButton, CButtonGroup, CModal, CModalBody, CModalHeader, CModalTitle } from '@coreui/react'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// The photo viewer (AGENTS_TO_DO.md 2026-10-16): a photo as large as the
// screen, with zoom - the wheel zooms around the cursor, a drag pans, a
// double click toggles fit / 100 %, the buttons zoom in / out / fit /
// show the real size; the keys + - 0 1 too. "Fit" - the whole photo in the
// window (never enlarged past it); zoom is relative to the photo's own
// pixels, from fit up to MAX_ZOOM.

const MAX_ZOOM = 8
const STEP = 1.25

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// `photo` - {src, title} or null (closed).
const PhotoViewer = ({ photo, onClose }) => {
  // the stage element (a state - the modal mounts it after opening)
  const [stage, setStage] = useState(null)
  // the photo's own size - of the photo `src` (a cached photo loads before
  // any effect could reset it, so it is keyed instead)
  const [loaded, setLoaded] = useState(null) // {src, w, h}
  const natural = loaded && loaded.src === photo?.src ? loaded : null
  const [box, setBox] = useState(null) // the stage's size
  const [shown, setView] = useState(null) // {src, zoom, x, y} - the photo's top-left in the stage, px
  const view = shown && natural && shown.src === natural.src ? shown : null
  const drag = useRef(null)

  const fitZoom = natural && box ? Math.min(1, box.w / natural.w, box.h / natural.h) : 1
  const centered = useCallback(
    (zoom) => ({ src: natural.src, zoom, x: (box.w - natural.w * zoom) / 2, y: (box.h - natural.h * zoom) / 2 }),
    [box, natural],
  )
  // a photo smaller than the stage stays centered on that axis
  const settle = useCallback(
    (v) => {
      const w = natural.w * v.zoom
      const h = natural.h * v.zoom
      return {
        src: natural.src,
        zoom: v.zoom,
        x: w <= box.w ? (box.w - w) / 2 : clamp(v.x, box.w - w, 0),
        y: h <= box.h ? (box.h - h) / 2 : clamp(v.y, box.h - h, 0),
      }
    },
    [box, natural],
  )
  // zoom to `zoom` keeping the stage point (px, py) in place
  const zoomAt = useCallback(
    (zoom, px, py) =>
      setView((v) => {
        if (!v || v.src !== natural?.src) return v
        const z = clamp(zoom, fitZoom, MAX_ZOOM)
        return settle({ zoom: z, x: px - ((px - v.x) * z) / v.zoom, y: py - ((py - v.y) * z) / v.zoom })
      }),
    [fitZoom, settle, natural],
  )
  const zoomBy = (factor) => view && zoomAt(view.zoom * factor, box.w / 2, box.h / 2)

  // the stage's size follows the window
  useEffect(() => {
    if (!stage) return undefined
    const measure = () => setBox({ w: stage.clientWidth, h: stage.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [stage])
  // once the photo's size and the stage's are known - fit
  useEffect(() => {
    if (natural && box && !view) setView(centered(fitZoom))
  }, [natural, box, view, centered, fitZoom])
  // keep the view inside a resized stage
  useEffect(() => {
    if (natural && box) setView((v) => (v && v.src === natural.src ? settle({ ...v, zoom: Math.max(v.zoom, fitZoom) }) : v))
  }, [box, natural, settle, fitZoom])

  // the wheel needs a non-passive listener (preventDefault)
  useEffect(() => {
    const el = stage
    if (!el || !natural) return undefined
    const onWheel = (e) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      setView((v) => {
        if (!v || v.src !== natural.src) return v
        const z = clamp(v.zoom * (e.deltaY < 0 ? STEP : 1 / STEP), fitZoom, MAX_ZOOM)
        const px = e.clientX - r.left
        const py = e.clientY - r.top
        return settle({ zoom: z, x: px - ((px - v.x) * z) / v.zoom, y: py - ((py - v.y) * z) / v.zoom })
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [stage, natural, fitZoom, settle])

  useEffect(() => {
    if (!photo) return undefined
    const onKey = (e) => {
      if (!view) return
      if (e.key === '+' || e.key === '=') zoomBy(STEP)
      else if (e.key === '-') zoomBy(1 / STEP)
      else if (e.key === '0') setView(centered(fitZoom))
      else if (e.key === '1') zoomAt(1, box.w / 2, box.h / 2)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onPointerDown = (e) => {
    if (!view) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, view }
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d) return
    setView(settle({ ...d.view, x: d.view.x + e.clientX - d.x, y: d.view.y + e.clientY - d.y }))
  }
  const onPointerUp = () => {
    drag.current = null
  }
  const onDoubleClick = (e) => {
    if (!view) return
    const r = stage.getBoundingClientRect()
    if (view.zoom > fitZoom * 1.01) setView(centered(fitZoom))
    else zoomAt(Math.max(1, fitZoom * 2), e.clientX - r.left, e.clientY - r.top)
  }

  const zoomable = view && fitZoom < MAX_ZOOM
  const canPan = view && natural && box && (natural.w * view.zoom > box.w + 1 || natural.h * view.zoom > box.h + 1)
  return (
    <CModal visible={Boolean(photo)} onClose={onClose} fullscreen className="aq-photo-viewer">
      <style>{`
        .aq-photo-viewer .modal-body { padding: 0; display: flex; overflow: hidden; background: #111; }
        .aq-photo-stage { position: relative; flex: 1 1 auto; overflow: hidden; touch-action: none; user-select: none; }
        .aq-photo-stage img { position: absolute; left: 0; top: 0; transform-origin: 0 0; max-width: none; }
      `}</style>
      <CModalHeader className="py-2">
        <CModalTitle className="fs-6 text-truncate me-3">{photo?.title}</CModalTitle>
        <div className="d-flex align-items-center gap-2 ms-auto me-3">
          <span className="small text-body-secondary" style={{ minWidth: '3.5rem', textAlign: 'right' }}>
            {view ? `${Math.round(view.zoom * 100)} %` : ''}
          </span>
          <CButtonGroup size="sm">
            <CButton color="secondary" variant="outline" disabled={!zoomable} onClick={() => zoomBy(1 / STEP)} title={t('Zoom out (-)')}>
              -
            </CButton>
            <CButton color="secondary" variant="outline" disabled={!zoomable} onClick={() => zoomBy(STEP)} title={t('Zoom in (+)')}>
              +
            </CButton>
            <CButton
              color="secondary"
              variant="outline"
              disabled={!view}
              onClick={() => setView(centered(fitZoom))}
              title={t('The whole photo (0)')}
            >
              {t('Fit')}
            </CButton>
            <CButton
              color="secondary"
              variant="outline"
              disabled={!view}
              onClick={() => zoomAt(1, box.w / 2, box.h / 2)}
              title={t('Real size (1)')}
            >
              100 %
            </CButton>
          </CButtonGroup>
        </div>
      </CModalHeader>
      <CModalBody>
        <div
          ref={setStage}
          className="aq-photo-stage"
          style={{ cursor: canPan ? (drag.current ? 'grabbing' : 'grab') : 'zoom-in' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}
          title={t('Wheel - zoom, drag - move, double click - fit / zoom in')}
        >
          {photo && (
            <img
              src={photo.src}
              alt={photo.title}
              draggable={false}
              onLoad={(e) => setLoaded({ src: photo.src, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              style={
                view
                  ? { width: natural.w, height: natural.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }
                  : { visibility: 'hidden' }
              }
            />
          )}
        </div>
      </CModalBody>
    </CModal>
  )
}

export default PhotoViewer

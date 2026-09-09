import React from 'react'

const hexToRgb = (hex) => {
  const clean = (hex || '#000000').replace('#', '')
  const n = parseInt(clean, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// Table-row preview for a Light Profile (AGENTS_TO_DO.md 2026-09-04
// table redesign round) - "колір-прозорість на чорному фоні" (color/
// opacity on a black background), same additive-mix-on-black formula
// `AquariumLightControlPanel.jsx`'s own Program diagram already uses
// (step 7 of the Light Program Editor roadmap), just evaluated once at
// this profile's own full `base_power_watts` rather than per Power
// Curve cell - a profile alone has no time axis to preview against.
const AquariumLightProfilePreview = ({ profile, mainChannels }) => {
  const referenceMax = Math.max(...mainChannels.filter((c) => c.enabled).map((c) => c.maxPowerWatts ?? 0), 1)

  let r = 0
  let g = 0
  let b = 0
  mainChannels.forEach((ch, i) => {
    if (!ch.enabled) return
    const spectrum = profile.channel_spectrum?.[i] ?? 0
    const watts = (spectrum / 100) * profile.base_power_watts
    const alpha = Math.min(watts / referenceMax, 1)
    const [cr, cg, cb] = hexToRgb(ch.color)
    r += cr * alpha
    g += cg * alpha
    b += cb * alpha
  })
  const color = `rgb(${Math.min(255, Math.round(r))}, ${Math.min(255, Math.round(g))}, ${Math.min(255, Math.round(b))})`

  return (
    <div style={{ width: 200, height: 30, background: '#000', borderRadius: 4 }}>
      <div style={{ width: '100%', height: '100%', background: color, borderRadius: 4 }} />
    </div>
  )
}

export default AquariumLightProfilePreview

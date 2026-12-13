import React from 'react'
import { BORDER_GREY } from './theme'

const hexToRgb = (hex) => {
  const clean = (hex || '#000000').replace('#', '')
  const n = parseInt(clean, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// Table-row preview for a Light Profile (AGENTS_TO_DO.md 2026-09-04
// table redesign round) - "колір-прозорість на чорному фоні" (color/
// opacity on a black background).
//
// Takes `channelWatts` (plain per-channel absolute Watts, not a
// `profile` row object) so the SAME component renders both the saved
// table-row preview (converted from the server record's own
// `channel_spectrum`/`base_power_watts`) and the live in-progress
// editor preview (straight from the row's own unsaved draft, which
// keeps absolute Watts as its one source of truth while editing -
// AGENTS_TO_DO.md 2026-09-07).
//
// Mixing model: "screen blend" (AGENTS_TO_DO.md 2026-09-07), the
// standard technique for combining several LIGHT sources (as opposed
// to paint/pigment) - per RGB component, `1 - Π(1 - alpha_i *
// colorNorm_i)` across every enabled channel, where `alpha_i` is that
// channel's own Watts relative to ITS OWN `maxPowerWatts`. Replaces two
// earlier attempts, neither of which alone satisfied every case this
// one does in a single, principled formula (no separate ad hoc
// brightness scalar):
// - A prior "weighted-average hue + max-ratio brightness" version kept
//   a single maxed channel vivid and avoided oversaturation, but capped
//   overall brightness at whatever the SINGLE most-loaded channel
//   reached - live-verified wrong: every enabled channel at its own
//   100% simultaneously still only averaged out to a muted mid-tone
//   (`rgb(174, 180, 146)`), not "maximum fill" - the user's own words,
//   "коли всі регулятори в 100%... очікую максимального заповнення
//   prevew яскравістю".
// - A still-earlier plain additive sum (each channel's own alpha times
//   its color, summed directly into r/g/b, then clamped) fixes THAT
//   case but reintroduces the ORIGINAL bug two rounds earlier this
//   same day: several only-moderately-loaded channels alone are enough
//   to blow every component past 255 and clip to solid white.
// Screen blend's own multiplicative-complement structure avoids both
// failure modes at once: a single active channel reduces to EXACTLY
// its own configured color (verified - the `Π` term degenerates to
// `1 - alpha*colorNorm` for just that one channel); several
// LOW/MODERATE alphas combine gently (each `(1 - alpha_i*colorNorm_i)`
// factor stays close to 1, so their product doesn't collapse toward 0
// as fast as a raw sum would blow past 255); and several channels all
// pushed toward their own 100% correctly trend toward a bright,
// desaturated (often near-white) result - physically how overlapping
// full-intensity light sources actually look, which is what "maximum
// fill" means once multiple different-colored channels are ALL near
// their own ceiling, not a sign of oversaturation.
const AquariumLightProfilePreview = ({ channelWatts, mainChannels }) => {
  let productR = 1
  let productG = 1
  let productB = 1
  mainChannels.forEach((ch, i) => {
    if (!ch.enabled || !ch.maxPowerWatts) return
    const alpha = Math.min((channelWatts?.[i] ?? 0) / ch.maxPowerWatts, 1)
    if (alpha <= 0) return
    const [cr, cg, cb] = hexToRgb(ch.color)
    productR *= 1 - alpha * (cr / 255)
    productG *= 1 - alpha * (cg / 255)
    productB *= 1 - alpha * (cb / 255)
  })
  const color = `rgb(${Math.round((1 - productR) * 255)}, ${Math.round((1 - productG) * 255)}, ${Math.round((1 - productB) * 255)})`

  return (
    <div
      className="ne-table-preview"
      style={{
        width: 200,
        height: 30,
        background: '#000',
        border: `1px solid ${BORDER_GREY}`,
        borderRadius: 4,
        overflow: 'hidden',
      }}
    >
      <div style={{ width: '100%', height: '100%', background: color }} />
    </div>
  )
}

export default AquariumLightProfilePreview

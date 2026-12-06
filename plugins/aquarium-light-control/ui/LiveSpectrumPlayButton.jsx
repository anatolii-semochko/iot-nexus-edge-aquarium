import React, { useEffect, useRef, useState } from 'react'
import AquariumTestStopButton from './AquariumTestStopButton'
import { isSameTestTarget, startAquariumTest, stopAquariumTest } from './aquariumTest'
import { LIVE_PREVIEW_DEBOUNCE_MS, LIVE_PREVIEW_HOLD_SEC, LIVE_PREVIEW_RENEW_SEC } from '../testPlayback.ts'

/**
 * Play in an open Spectrum Profile editor (2026-12-06): the node keeps
 * showing what the form holds - every change of the spectrum or the power
 * goes to it (debounced) - until Stop, or until this editor closes (its
 * unmount stops the preview: no hooks in the editors around it). The
 * server holds each request LIVE_PREVIEW_HOLD_SEC, renewed while playing.
 * `liveTest` - the process's live `test` metric: another test started
 * elsewhere takes the node, and this one stops claiming it.
 */
const LiveSpectrumPlayButton = ({ processId, channelSpectrum, basePowerWatts, liveTest, label }) => {
  const [playing, setPlaying] = useState(false)
  // a refused request (no right to control the light...) ends the preview and says why
  const [error, setError] = useState(null)
  const playingRef = useRef(false)
  const seenRunning = useRef(false)
  const payloadRef = useRef(null)
  payloadRef.current = { channelSpectrum, basePowerWatts }
  const payloadKey = JSON.stringify(payloadRef.current)

  const send = () =>
    startAquariumTest(processId, {
      kind: 'liveSpectrum',
      ...payloadRef.current,
      durationMs: LIVE_PREVIEW_HOLD_SEC * 1000,
    }).catch((e) => {
      if (!playingRef.current) return
      setPlay(false)
      setError(e?.message ?? String(e))
    })

  const setPlay = (on) => {
    playingRef.current = on
    seenRunning.current = false
    setPlaying(on)
  }

  // the form changed while playing - to the node, debounced (the start too)
  useEffect(() => {
    if (!playing) return undefined
    const timer = setTimeout(send, LIVE_PREVIEW_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [playing, payloadKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // held on the server for LIVE_PREVIEW_HOLD_SEC - renewed while playing
  useEffect(() => {
    if (!playing) return undefined
    const timer = setInterval(send, LIVE_PREVIEW_RENEW_SEC * 1000)
    return () => clearInterval(timer)
  }, [playing]) // eslint-disable-line react-hooks/exhaustive-deps

  // the server's view: once seen running, a different (or no) test means it was taken over / stopped
  const running = isSameTestTarget(liveTest, 'liveSpectrum')
  useEffect(() => {
    if (!playing) return
    if (running) seenRunning.current = true
    else if (seenRunning.current) setPlay(false)
  }, [playing, running])

  // the editor closed - the preview ends with it
  useEffect(
    () => () => {
      if (playingRef.current) stopAquariumTest(processId).catch(() => {})
    },
    [processId],
  )

  return (
    <>
      <AquariumTestStopButton
        active={playing}
        onStart={() => {
          setError(null)
          setPlay(true)
        }}
        onStop={() => {
          setPlay(false)
          stopAquariumTest(processId).catch(() => {})
        }}
        label={label}
      />
      {error && <span className="text-danger small">{error}</span>}
    </>
  )
}

export default LiveSpectrumPlayButton

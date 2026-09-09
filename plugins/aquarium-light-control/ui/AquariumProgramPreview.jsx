import React from 'react'

// Table-row preview for a Program (AGENTS_TO_DO.md 2026-09-04 table
// redesign round) - deliberately a placeholder for now. The user's own
// instruction: "На цьому кроці створи просто преов'ю компоненти.
// Заповнимо її пізніше, коли виправимо program preview" (just create
// the preview component on this step - we'll fill it in later, once the
// Program preview itself gets fixed) - the real content ("крива на
// кольоро-градуйованому фоні", a curve over a color-graduated
// background) will reuse `ProgramDiagram` from
// `AquariumLightControlPanel.jsx` once that's ready to be revisited.
const AquariumProgramPreview = () => (
  <div
    style={{
      width: 200,
      height: 30,
      background: 'var(--cui-tertiary-bg)',
      borderRadius: 4,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    <span className="text-body-secondary small">preview</span>
  </div>
)

export default AquariumProgramPreview

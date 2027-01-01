import React, { useLayoutEffect, useRef, useState } from 'react'
import { helpFor } from 'src/components/help/Help'
import AquariumCabinet from './AquariumCabinet'
import AquariumInfoPanel from './AquariumInfoPanel'
import ControlPanel from './ControlPanel'
import DashboardPopups from './DashboardPopups'
import GaugeConfigModal from './GaugeConfigModal'
import LightPanel from './LightPanel'
import PhotoBlock from './PhotoBlock'
import RemoteBlock from './RemoteBlock'

// The aquarium drawn whole (AGENTS_TO_DO.md 2026-10-11, AQUARIUM V5.png;
// split out 2026-10-16, tech debt 16): the main light's panel on top
// (shown / hidden by the Light icon), the tank scene, the cabinet under it
// with the newest photo and the control panel, the popups and a gauge's
// gear. It draws what it is given - the live dashboard
// (AquariumDashboard.jsx) and the demo (plugins/aquarium-demo) both use it;
// what isn't in `live` comes from the series / dashboard sources around it
// (seriesSource.jsx, dashboardSource.jsx).
//
// `elements` - what the scene shows (a demo frame included);
// `settingsElements` - the ones Service -> Settings edits (default
// `elements`); `live` - useAquariumLive's result, null without an
// aquarium; `name` - the nameplate; `storageKey` - the views' cookie
// prefix; `part` - "all" or "scene"; `prefs` / `setPrefs` - the light
// panel and the popups' tabs (persisted by the owner); `onSelectAquarium`
// - the nameplate's chooser (null - none); `onValueChange(elementId,
// valueKey, changes)` - a gauge setting; `lightAvailable`.
const AquariumView = ({
  elements,
  settingsElements = elements,
  live,
  name,
  storageKey,
  part = 'all',
  prefs,
  setPrefs,
  onSelectAquarium = null,
  onValueChange,
  lightAvailable,
  onlyPopup = null,
  onPopupClose,
}) => {
  // 'history' | 'service' | 'maintenance' | 'photos' | null; `maintenanceItem`
  // - the maintenance list's item whose popup is open
  const [popup, setPopup] = useState(onlyPopup)
  const [maintenanceItem, setMaintenanceItem] = useState(null)
  const [photosChanged, setPhotosChanged] = useState(0)
  const [configId, setConfigId] = useState(null)
  // the light strip is a third of the aquarium panel's height (without the cabinet) - measured live
  const panelRef = useRef(null)
  const [panelHeight, setPanelHeight] = useState(null)
  useLayoutEffect(() => {
    const el = panelRef.current
    if (!el) return undefined
    const ro = new ResizeObserver(([e]) => setPanelHeight(e.contentRect.height))
    ro.observe(el)
    return () => ro.disconnect()
  }, [part])
  const configElement = settingsElements.find((e) => e.id === configId) ?? null
  const changeGaugeLimit = (key, field, value) => {
    const v = key === 'main' ? configElement : configElement.extra.find((x) => x.key === key)
    onValueChange(configElement.id, key, { limits: { ...v.limits, [field]: value } })
  }

  const popups = (
    <DashboardPopups
      popup={popup}
      maintenanceItem={maintenanceItem}
      onClose={() => (onlyPopup ? onPopupClose() : setPopup(null))}
      name={name}
      prefs={prefs}
      setPrefs={setPrefs}
      live={live}
      elements={elements}
      settingsElements={settingsElements}
      onValueChange={onValueChange}
      onPhotosChanged={() => setPhotosChanged((n) => n + 1)}
    />
  )
  // one popup of it alone (the park's panel)
  if (onlyPopup) return popups
  if (part === 'scene') return <AquariumInfoPanel elements={elements} storageKey={storageKey} />

  return (
    // container of the `cqw` sizes (the cabinet, the panel's title row)
    <div className="mb-4" style={{ containerType: 'inline-size' }}>
      {lightAvailable && prefs.lightPanel && (
        <div className="mb-2">
          <LightPanel live={live} height={panelHeight ? panelHeight / 3 : undefined} />
        </div>
      )}
      <div ref={panelRef} {...helpFor('aquarium.scene')}>
        <AquariumInfoPanel elements={elements} onConfigureGauge={setConfigId} storageKey={storageKey} />
      </div>
      {/* the photo sets the row height; the panel fills its part of the opening */}
      <AquariumCabinet columns={[3, 2]}>
        {live?.remote ? (
          <RemoteBlock remote={live.remote} />
        ) : (
          <PhotoBlock aquariumNodeId={live?.aquarium?.id ?? null} reloadToken={photosChanged} onOpen={() => setPopup('photos')} />
        )}
        <ControlPanel
          elements={elements}
          live={live}
          name={name}
          onSelectAquarium={onSelectAquarium}
          lightShown={prefs.lightPanel}
          lightAvailable={lightAvailable}
          onToggleLight={() => setPrefs({ lightPanel: !prefs.lightPanel })}
          onOpen={(next, item) => {
            setPopup(next)
            setMaintenanceItem(item ?? null)
          }}
        />
      </AquariumCabinet>
      {popups}
      <GaugeConfigModal element={configElement} onClose={() => setConfigId(null)} onLimitChange={changeGaugeLimit} />
    </div>
  )
}

export default AquariumView

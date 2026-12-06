/* eslint-disable @typescript-eslint/no-explicit-any -- configs / nodes are loose JSON */
/**
 * The light's devices by ROLE (AGENTS_TO_DO.md 2026-10-16, tech debt 12) -
 * like the rest of the aquarium: each device on the light node / its panel
 * carries `capabilities.role`, the processes' configs hold no device ids
 * (they did - a second light node couldn't be cloned). Channel k (1-based,
 * the config's mainChannels / externalChannels order):
 * - light node: "light-heartbeat", "light-target-k" / "light-actual-k"
 *   (a main channel's power target / measured power), "light-dimmer-k" (an
 *   external channel); a real board (not simulated) also "light-state-k" /
 *   "light-current-k" (a main channel's state code / string current, mA),
 *   "light-max-k" / "light-max-stored-k" (its power limit in the node's
 *   flash: the one to set / the one the node keeps), "light-clear-faults"
 *   (clears every channel's latched fault),
 *   "light-supply-voltage", "light-faults" (the latched-fault channel mask);
 * - panel node: "panel-heartbeat", "panel-display", "panel-buzzer",
 *   "panel-button-auto", "panel-button-manual-short",
 *   "panel-button-manual-long".
 * `withLightDevices` fills the ids the light control's code reads (the old
 * config field names) from the nodes' roles - one place, every tick.
 */

export const LIGHT_ROLES = {
  heartbeat: "light-heartbeat",
  target: (k: number) => `light-target-${k}`,
  actual: (k: number) => `light-actual-${k}`,
  dimmer: (k: number) => `light-dimmer-${k}`,
  state: (k: number) => `light-state-${k}`,
  current: (k: number) => `light-current-${k}`,
  max: (k: number) => `light-max-${k}`,
  maxStored: (k: number) => `light-max-stored-${k}`,
  supplyVoltage: "light-supply-voltage",
  faults: "light-faults",
  clearFaults: "light-clear-faults",
};
export const PANEL_ROLES = {
  heartbeat: "panel-heartbeat",
  display: "panel-display",
  buzzer: "panel-buzzer",
  buttonAuto: "panel-button-auto",
  buttonShort: "panel-button-manual-short",
  buttonLong: "panel-button-manual-long",
};

export type RoleMap = Map<string, number>;

/** A node's devices by role (GET /nodes/:id's `devices`). */
export const rolesOf = (node: { devices?: { id: number; capabilities?: { role?: string } }[] } | null | undefined): RoleMap =>
  new Map((node?.devices ?? []).filter((d) => d.capabilities?.role).map((d) => [d.capabilities!.role!, d.id]));

/** The light control's config with its devices' ids from the nodes' roles (`light` - the light node's, `panel` - the panel's). */
export function withLightDevices(config: any, light: RoleMap, panel: RoleMap): any {
  return {
    ...config,
    lightHeartbeatDeviceId: light.get(LIGHT_ROLES.heartbeat),
    // a real board only
    clearFaultsDeviceId: light.get(LIGHT_ROLES.clearFaults),
    panelHeartbeatDeviceId: panel.get(PANEL_ROLES.heartbeat),
    displayDeviceId: panel.get(PANEL_ROLES.display),
    buzzerDeviceId: panel.get(PANEL_ROLES.buzzer),
    button1CounterDeviceId: panel.get(PANEL_ROLES.buttonAuto),
    button2ShortCounterDeviceId: panel.get(PANEL_ROLES.buttonShort),
    button2LongCounterDeviceId: panel.get(PANEL_ROLES.buttonLong),
    mainChannels: Array.isArray(config?.mainChannels)
      ? config.mainChannels.map((c: any, i: number) => ({
          ...c,
          targetDeviceId: light.get(LIGHT_ROLES.target(i + 1)),
          actualDeviceId: light.get(LIGHT_ROLES.actual(i + 1)),
          // a real board only (none on a simulated node)
          stateDeviceId: light.get(LIGHT_ROLES.state(i + 1)),
          maxDeviceId: light.get(LIGHT_ROLES.max(i + 1)),
          maxStoredDeviceId: light.get(LIGHT_ROLES.maxStored(i + 1)),
        }))
      : config?.mainChannels,
    externalChannels: Array.isArray(config?.externalChannels)
      ? config.externalChannels.map((c: any, i: number) => ({ ...c, deviceId: light.get(LIGHT_ROLES.dimmer(i + 1)) }))
      : config?.externalChannels,
  };
}

/** The light node's target / actual pairs, channel by channel (k = 1, 2, ... while both exist) - the light simulation's channels. */
export function channelPairs(light: RoleMap): { name: string; targetDeviceId: number; actualDeviceId: number }[] {
  const out: { name: string; targetDeviceId: number; actualDeviceId: number }[] = [];
  for (let k = 1; light.has(LIGHT_ROLES.target(k)) && light.has(LIGHT_ROLES.actual(k)); k++) {
    out.push({ name: `Channel ${k}`, targetDeviceId: light.get(LIGHT_ROLES.target(k))!, actualDeviceId: light.get(LIGHT_ROLES.actual(k))! });
  }
  return out;
}

/**
 * A process's cache of its nodes' role maps (GET /nodes/:id) - dropped by
 * the change events (a device / node edited), the TTL the safety net.
 */
export function createNodeRoleCache(apiClient: any, onEntityChange: (tables: string[], fn: () => void) => void, ttlMs: number) {
  const cache = new Map<number, { at: number; roles: Promise<RoleMap> }>();
  onEntityChange(["devices", "nodes"], () => cache.clear());
  return (nodeId: number): Promise<RoleMap> => {
    const hit = cache.get(nodeId);
    if (hit && Date.now() - hit.at < ttlMs) return hit.roles;
    const roles = apiClient.request(`/nodes/${nodeId}`).then(rolesOf);
    cache.set(nodeId, { at: Date.now(), roles });
    roles.catch(() => {
      if (cache.get(nodeId)?.roles === roles) cache.delete(nodeId);
    });
    return roles;
  };
}

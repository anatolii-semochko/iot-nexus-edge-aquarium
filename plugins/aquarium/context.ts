/**
 * Aquarium topology for orchestrator-side processes (AGENTS_TO_DO.md
 * 2026-10-09) - everything is found by id and role, never by name
 * (nexus-edge AGENTS.md section 87):
 * - the aquarium = its Aquarium Control node (the process's own node_id);
 * - its modules = nodes whose parent_id is that node;
 * - each device = `capabilities.role` within its node;
 * - the light = an attached aquarium-light-control node; its channel
 *   devices come from its own process's `mainChannels` config.
 *
 * Shared by every aquarium process kind. Cached per aquarium for
 * TOPOLOGY_TTL_MS so a 1 Hz tick doesn't refetch nodes every second.
 */

export interface TopologyDevice {
  id: number;
  role: string;
  nodeId: number;
  readOnly: boolean;
}

export interface TopologyNode {
  id: number;
  type: string;
  name: string;
  simulated: boolean;
  devices: Map<string, TopologyDevice>; // by role
}

export interface Topology {
  aquariumNodeId: number;
  nodes: TopologyNode[]; // the aquarium node first, then its modules
  byType: Map<string, TopologyNode>;
  controlProcess: { id: number; config: any } | null;
  lightProcess: { id: number; config: any } | null;
  fetchedAt: number;
}

const TOPOLOGY_TTL_MS = 30_000;

export const NODE_TYPES = {
  control: "aquarium-control",
  co2: "aquarium-co2-control",
  waterQuality: "aquarium-water-quality",
  dosing: "aquarium-nutrient-dosing",
  light: "aquarium-light-control",
} as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- apiClient lives in nexus-edge's orchestrator package (see aquarium-light-control/process.ts header)
export function createTopologyCache(apiClient: any) {
  const cache = new Map<number, Topology>();

  async function load(aquariumNodeId: number): Promise<Topology> {
    const [nodes, processes] = await Promise.all([apiClient.listNodes(), apiClient.listProcesses()]);
    const members = nodes.filter((n: any) => n.id === aquariumNodeId || n.parent_id === aquariumNodeId);
    members.sort((a: any, b: any) => (a.id === aquariumNodeId ? -1 : b.id === aquariumNodeId ? 1 : a.id - b.id));
    const withDevices: TopologyNode[] = await Promise.all(
      members.map(async (n: any) => {
        const full = await apiClient.request(`/nodes/${n.id}`);
        const devices = new Map<string, TopologyDevice>();
        for (const d of full.devices ?? []) {
          const role = d.capabilities?.role;
          if (role) devices.set(role, { id: d.id, role, nodeId: n.id, readOnly: Boolean(d.capabilities?.readOnly) });
        }
        return { id: n.id, type: n.type, name: n.name, simulated: Boolean(n.simulated), devices };
      }),
    );
    const byType = new Map<string, TopologyNode>();
    for (const n of withDevices) if (!byType.has(n.type)) byType.set(n.type, n);
    const light = byType.get(NODE_TYPES.light);
    const pick = (kind: string, nodeId: number | undefined) => {
      const p = nodeId === undefined ? undefined : processes.find((x: any) => x.kind === kind && x.node_id === nodeId);
      return p ? { id: p.id, config: p.config ?? {} } : null;
    };
    return {
      aquariumNodeId,
      nodes: withDevices,
      byType,
      controlProcess: pick(NODE_TYPES.control, aquariumNodeId),
      lightProcess: pick(NODE_TYPES.light, light?.id),
      fetchedAt: Date.now(),
    };
  }

  return {
    async get(aquariumNodeId: number): Promise<Topology> {
      const cached = cache.get(aquariumNodeId);
      if (cached && Date.now() - cached.fetchedAt < TOPOLOGY_TTL_MS) return cached;
      const fresh = await load(aquariumNodeId);
      cache.set(aquariumNodeId, fresh);
      return fresh;
    },
  };
}

/** Finds a device by role across the aquarium's nodes (roles are unique per aquarium by node-type design). */
export function deviceByRole(topology: Topology, role: string, nodeType?: string): TopologyDevice | undefined {
  for (const n of topology.nodes) {
    if (nodeType && n.type !== nodeType) continue;
    const d = n.devices.get(role);
    if (d) return d;
  }
  return undefined;
}

/**
 * Timed-output window tracking (device type `timed-output`): the node
 * acts on a CHANGE of the commanded value - N > 0 opens a window of N ms
 * from that moment, 0 closes it. Used by the simulation to play the
 * firmware, and by control processes to know whether their own window
 * is still running.
 */
export function createWindowTracker() {
  const last = new Map<number, { value: number; endsAt: number }>();
  return {
    observe(deviceId: number, value: number, now: number): boolean {
      const prev = last.get(deviceId);
      if (!prev || prev.value !== value) {
        // The first observation after a restart can't know when the window
        // started - treat an already-nonzero value as already ended.
        const endsAt = !prev ? now : value > 0 ? now + value : now;
        last.set(deviceId, { value, endsAt });
      }
      return now < (last.get(deviceId)?.endsAt ?? 0);
    },
  };
}

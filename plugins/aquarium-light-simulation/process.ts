/**
 * "aquarium-light-simulation" process kind - a Simulation process
 * (AGENTS_TO_DO.md, 2026-08-29) for the aquarium-light-control node's own
 * `light-power-actual` devices (readOnly Watts sensor, real EdgeX
 * profile - see Rasbora core's PUT /devices/:id/simulate-auto's own
 * comment for why this needs that route rather than .../reading). Ramps
 * each channel's simulated actual power toward its own `light-power-
 * target` value over successive ticks, the same soft-start behavior a
 * real PT4115 constant-current driver would produce - instead of jumping
 * instantly (unrealistic) or sitting at 0 forever with nothing driving it
 * (which would make ../aquarium-light-control/process.ts's own tolerance/
 * grace-period error check permanently false-positive on a fully virtual
 * node - see that file's own step 5).
 *
 * Auto-activated by Rasbora core's routes/nodes.ts `PATCH
 * /nodes/:id/simulated` (Phase 0) - this runner only checks
 * `process.status`, sleeping immediately when it's "off" (the light node
 * isn't currently in simulated mode). One process for all the channels:
 * the target / actual pairs by their roles on its node ("light-target-k" /
 * "light-actual-k", aquarium-light-control/lightDevices.ts - 2026-10-16;
 * were `config.channels` device ids), not 8 separate identical processes.
 */

import { channelPairs, createNodeRoleCache } from "../aquarium-light-control/lightDevices.ts";
import { wem } from "../aquarium/wem.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry/apiClient/logger types live in Rasbora's own orchestrator package, not importable here (see aquarium-light-control/process.ts's own file header for the full reasoning - same dependency-free plugin mechanism).
export default function registerAquariumLightSimulation(register: any, { apiClient, logger, onEntityChange, tickIntervalMs }: any): void {
  const steppedAt = new Map<number, number>(); // process id -> its last turn
  // Per-channel in-memory "last simulated actual" (resets cleanly on
  // orchestrator restart, same defensive stance as aquarium-light-
  // control.ts's own in-memory maps) - avoids a getDevice round trip for
  // the actual value every tick once seeded; only the target needs a
  // fresh read each tick since aquarium-light-control's own runner is the
  // only other writer of it.
  const lastActual = new Map<string, number>(); // keyed `${processId}:${channelIndex}`

  // Current values of many devices in one call; single reads against an
  // older core without the batch route.
  const readBatch = async (ids: number[]): Promise<Map<number, unknown>> => {
    const out = new Map<number, unknown>();
    if (typeof apiClient.getDeviceValues === "function") {
      const { values } = await apiClient.getDeviceValues([...new Set(ids)]);
      for (const id of ids) if (values?.[id] && values[id].source !== "error") out.set(id, values[id].value);
      return out;
    }
    await Promise.all(ids.map(async (id) => out.set(id, (await apiClient.getDevice(id)).value)));
    return out;
  };
  const CAPABILITIES_TTL_MS = 3600_000;
  const capabilities = new Map<number, { at: number; caps: any }>();
  // a device's capabilities edited - re-read at once (change events)
  onEntityChange(["devices"], () => capabilities.clear());
  const capabilitiesOf = async (id: number) => {
    const hit = capabilities.get(id);
    if (hit && Date.now() - hit.at < CAPABILITIES_TTL_MS) return hit.caps;
    const caps = (await apiClient.getDevice(id)).capabilities ?? {};
    capabilities.set(id, { at: Date.now(), caps });
    return caps;
  };

  // its node's devices by role (lightDevices.ts), re-read when a device / node changes
  const nodeRoles = createNodeRoleCache(apiClient, onEntityChange, CAPABILITIES_TTL_MS);

  register("aquarium-light-simulation", async (process: any) => {
    // Two independent gates (AGENTS_TO_DO.md, 2026-08-29 - found live: the
    // Simulator page's own ON/OFF switch alone wasn't enough, this kept
    // running while the light node's own simulated toggle was off) -
    // `status` is this process's own Simulator-page switch, and
    // `simulationTargetSimulated` (apps/api's simulationTarget.ts) is
    // whether the light node itself is currently in simulated mode. Both
    // must be true, or sleep.
    if (process.status !== "on" || !process.simulationTargetSimulated) return;

    const { rampWattsPerSecond } = process.config ?? {};
    const channels = process.node_id == null ? [] : channelPairs(await nodeRoles(process.node_id));
    if (channels.length === 0) {
      logger.warn({ processId: process.id }, "aquarium-light-simulation: no light-target-k / light-actual-k devices on its node");
      await apiClient.setCritical(process.id, true);
      await apiClient.syncMessages(process.id, "error", [
        { code: "missing_channels_config", level: 1, ...wem("No light channel devices (roles light-target-k / light-actual-k) on its node") },
      ]);
      return;
    }

    // Default chosen against aquarium-light-control's own defaults
    // (powerErrorGraceSeconds: 5, maxPowerWatts: 20 per channel) - a full
    // 0->20W ramp at 8W/s finishes in 2.5s, comfortably inside the 5s
    // grace window so a legitimate target change never trips that
    // process's own tolerance check while this one is still catching up.
    // the ramp is per second - the step is for the time since the last turn (one tick after a pause)
    const now = Date.now();
    const since = now - (steppedAt.get(process.id) ?? 0);
    steppedAt.set(process.id, now);
    const step = ((rampWattsPerSecond ?? 8) * (since < tickIntervalMs * 3 ? since : tickIntervalMs)) / 1000;

    // Error casting (AGENTS_TO_DO.md, 2026-08-29) - a simulation process
    // is still just a process: if the data it depends on (here, the
    // target/actual devices themselves) becomes unavailable or something
    // else goes wrong mid-tick, that's a real error, same as any other
    // process kind's own tolerance/health checks - setCritical + own row
    // background + WemRow message + casting into whatever Message Groups
    // this process is a member of (ProcessSettingsModal's own Message
    // Groups section - generic, untouched here) all already come for
    // free from calling the exact same setCritical/syncMessages pair
    // aquarium-light-control's own step 5 uses, per channel that fails.
    const errorEntries: { code: string; level: number; text: string }[] = [];

    // Every channel's target and actual in ONE batch read (core POST
    // /devices/values, Rasbora AGENTS.md section 88); the targets' static
    // capabilities (min/max) from a cache refreshed hourly.
    const valid = channels.filter((c: any) => c?.targetDeviceId !== undefined && c?.actualDeviceId !== undefined);
    const batch = await readBatch(valid.flatMap((c: any) => [c.targetDeviceId, c.actualDeviceId]));

    for (let i = 0; i < channels.length; i++) {
      const channel = channels[i];
      if (channel?.targetDeviceId === undefined || channel?.actualDeviceId === undefined) continue;

      try {
        if (!batch.has(channel.targetDeviceId)) throw new Error("target device unreadable");
        const targetDevice = { value: batch.get(channel.targetDeviceId), capabilities: await capabilitiesOf(channel.targetDeviceId) };
        const targetW = Number(targetDevice.value);
        if (!Number.isFinite(targetW)) {
          errorEntries.push({
            code: `channel_${i}_invalid_target`,
            level: 1,
            text: `${channel.name ?? `Channel ${i + 1}`}: target device reported a non-numeric value`,
          });
          continue;
        }

        // Range validation (AGENTS_TO_DO.md, 2026-08-30) - reads the
        // target device's own declared capabilities.min/max (apps/api's
        // routes/devices.ts, e.g. light-power-target's 0-20W) rather than
        // a redundant separate config field on this process, so the same
        // check works for any future simulation kind driven off a target
        // device with its own min/max, not just this one. Skips (not
        // clamps) an out-of-range target - -1W or a value above
        // maxPowerConfigured on the real device means something upstream
        // already went wrong (a bad manual override, a bug in whatever set
        // it), and silently ramping toward it anyway would hide that.
        const { min, max } = targetDevice.capabilities ?? {};
        if ((typeof min === "number" && targetW < min) || (typeof max === "number" && targetW > max)) {
          errorEntries.push({
            code: `channel_${i}_target_out_of_range`,
            level: 1,
            text: `${channel.name ?? `Channel ${i + 1}`}: target ${targetW}W is outside the configured range (${min ?? "-inf"} to ${max ?? "inf"}W)`,
          });
          continue;
        }

        const key = `${process.id}:${i}`;
        const previous = lastActual.get(key);
        let actualW: number;
        if (previous === undefined) {
          // First tick since activation/restart - seed from whatever EdgeX
          // already reports (0 on a brand-new device) instead of assuming
          // 0, so a restart mid-ramp doesn't snap back to the bottom.
          const current = Number(batch.get(channel.actualDeviceId));
          actualW = Number.isFinite(current) ? current : 0;
        } else {
          actualW = previous;
        }

        const delta = targetW - actualW;
        actualW = Math.abs(delta) <= step ? targetW : actualW + Math.sign(delta) * step;
        actualW = Math.round(actualW * 1000) / 1000; // avoid float drift accumulating over many ticks

        lastActual.set(key, actualW);
        // Skip the write once converged and already published (steady
        // state) - no point re-asserting the same value every tick, same
        // "don't write what hasn't changed" instinct as elsewhere in this
        // codebase's own tick-load history (AGENTS_TO_DO.md, 2026-08-29 CPU
        // investigation).
        if (previous === undefined || actualW !== previous) {
          await apiClient.simulateDevice(channel.actualDeviceId, actualW);
        }
      } catch (err) {
        // A device fetch/write failing (deleted device, EdgeX/API
        // unreachable, ...) - exactly the "heater and air conditioner
        // unavailable" case from the user's own spec.
        errorEntries.push({
          code: `channel_${i}_simulation_error`,
          level: 1,
          text: `${channel.name ?? `Channel ${i + 1}`}: ${(err as Error).message}`,
        });
      }
    }

    await apiClient.setCritical(process.id, errorEntries.length > 0);
    await apiClient.syncMessages(process.id, "error", errorEntries);
  });
}

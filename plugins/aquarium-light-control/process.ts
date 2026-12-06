/**
 * "aquarium-light-control" process kind - the software-side control loop
 * for BOTH the aquarium-light-control node (16 main-channel Devices + 4
 * external-channel Devices) AND the aquarium-light-control-panel node
 * (display, buzzer, 3 button-press counters) - one shared process across
 * two physical nodes, confirmed with the user (AGENTS_TO_DO.md's own
 * Q&A: "так, як в інших: STM32, CAN, heartbeat" - each node still gets
 * its own heartbeat/CAN presence, they just run one control loop
 * together). Device/node *types* stay in nexus-edge core's own public
 * Library (devices/) - this file is the project-specific "recipe", same
 * extension-point pattern `../control-node/process.ts` already
 * established (that file's own header comment explains the mechanism
 * itself in full).
 *
 * AUTO mode (AGENTS_TO_DO.md 2026-09-12/13, Seasons/profile-hierarchy
 * spec, execution plan step 8) is driven by DMCTW - see the "--- 4.5."
 * section below for the fetch, `plugins/aquarium-light-control/
 * dmctw.ts` (API container) for the actual per-minute per-channel
 * computation. Originally a permanent 0W stub ("Систему роботи і
 * редагування імітації світлового дня будемо робити окремою таскою, на
 * початок - встанови якусь заглушку") until the full profile hierarchy
 * (dailyCurve/lightProfile/dailyProfile/weeklyProfile/monthlyProfile/
 * yearlyProfile) existed to compute a real target from.
 *
 * MANUAL mode (driven by the panel's own Button 2) is unrelated to any
 * of that - it applies a Template's own spectrum/base-power directly to
 * the main channels, no DMCTW/profile-hierarchy involvement at all.
 * "Scheduled" vs "full" template list (Button 2's own long-press
 * switch) both still resolve to the SAME full alphabetical list - MANUAL
 * cycling was never tied to Programs/Seasons, this is unchanged by any
 * of the above.
 */

// Sibling plugin file, not a nexus-edge package import - shared with the
// UI so both sides read the same Test durations.
import { DEFAULT_TEST_DURATION_SEC } from "./testPlayback.ts";
import { inQuietHours } from "../aquarium/messages.ts";
import { createNodeRoleCache, withLightDevices } from "./lightDevices.ts";

// A channel target's decimals (W): 1 mW - fine enough for a 1 W channel's
// 1 % steps, coarse enough to drop floating-point noise (divided by a whole
// power of ten, so 0.3 stays 0.3, not 0.30000000000000004).
const TARGET_W_DECIMALS = 3;
const TARGET_W_SCALE = 10 ** TARGET_W_DECIMALS;
const roundTargetW = (watts: number) => Math.round(watts * TARGET_W_SCALE) / TARGET_W_SCALE;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry/apiClient/logger/alarm-policy types live in nexus-edge's own orchestrator package, not importable here (see file header) - keeping this file dependency-free is the point, not a shortcut.
export default function registerAquariumLightControl(
  register: any,
  { apiClient, logger, determineAlarmPlan, driveSoundOutput, silenceSoundOutput, onEntityChange, cachedRead }: any,
): void {
  // Per-process in-memory state - resets cleanly on orchestrator
  // restart, same defensive stance as every other process kind's own
  // in-memory maps this session (weather-control's lastLightLevel,
  // control-node's lastHeartbeat).
  const lastLightHeartbeat = new Map<number, number>();
  const lastPanelHeartbeat = new Map<number, number>();
  const lastButton1Count = new Map<number, number>();
  const lastButton2ShortCount = new Map<number, number>();
  const lastButton2LongCount = new Map<number, number>();

  // Lighting mode state - "Auto"/"Mute" (Button 1) and "Manual"/cycle
  // (Button 2) are USER-FACING lighting concepts, not the platform's own
  // per-device Dual Devices Model AUTO/MANUAL (confirmed with the user,
  // AGENTS_TO_DO.md's own Q&A) - every Device this process writes always
  // stays in platform AUTO, this is a separate state machine layered on
  // top of it.
  const lightingMode = new Map<number, "auto" | "manual">();
  const manualListMode = new Map<number, "scheduled" | "full">();
  const manualIndex = new Map<number, number>();  // 0 = OFF, 1..N = template index (1-based) in the current list
  const lastButtonActivityAt = new Map<number, number>();

  // Buzzer mute state - "зупинка сигналу зумера працює ДО ПІДВИЩЕННЯ
  // РІВНЯ WE" (AGENTS_TO_DO.md) - holds until the active WE condition's
  // own signature changes, same "mute doesn't mean the SAME condition
  // stays silent forever" semantics control-node's own escalation reset
  // already established, reimplemented here since determineAlarmPlan/
  // driveSoundOutput (alarmPolicy.ts/soundOutput.ts) have no mute concept
  // of their own - they just play whatever plan they're given each tick.
  // The quiet hours of the aquarium this light belongs to (its node's
  // parent - the Aquarium Control node; that process's config
  // `signaling.quietHours`); none without one. Re-read when a process or a
  // node changes (change events - nexus-edge changeEvents.ts), QUIET_TTL_MS
  // the safety net.
  const QUIET_TTL_MS = 10 * 60_000;
  const quietCache = new Map<number, { at: number; quiet: any }>();
  onEntityChange(["processes", "nodes"], () => quietCache.clear());
  async function aquariumQuietHours(nodeId: number | null): Promise<any> {
    if (nodeId == null) return undefined;
    const cached = quietCache.get(nodeId);
    if (cached && Date.now() - cached.at < QUIET_TTL_MS) return cached.quiet;
    let quiet;
    try {
      const node = await apiClient.request(`/nodes/${nodeId}`);
      const processes = node?.parent_id != null ? await apiClient.listProcesses() : [];
      quiet = processes.find((p: any) => p.kind === "aquarium-control" && p.node_id === node.parent_id)?.config?.signaling?.quietHours;
    } catch {
      quiet = undefined;
    }
    quietCache.set(nodeId, { at: Date.now(), quiet });
    return quiet;
  }
  const buzzerMuted = new Map<number, boolean>();
  const buzzerMutedSignature = new Map<number, string>();

  // Main-channel error grace period - when did each channel's own target
  // last change? (Node Aquarium Light.txt's own tolerance/grace-period
  // requirement - a channel ramping toward a fresh target must not be
  // flagged as an error just because it hasn't arrived yet.)
  const mainTargetChangedAt = new Map<string, number>();  // keyed `${processId}:${channelIndex}`

  // A real board (CAN, plugins/nodes/aquarium-light-control/firmware
  // src/config.h ChannelState): its channel state codes the process acts on.
  const BOARD_NOT_CONFIGURED = 2;
  const BOARD_LIMITED = 3;
  const BOARD_FAULTS: Record<number, string> = {
    10: "its current sensor (INA219) does not answer",
    11: "over its power limit",
    12: "open string - no current at the set duty",
    13: "current without PWM - the driver is stuck on",
  };
  // The node keeps each channel's power limit in its flash; the process
  // keeps it equal to the channel's maxPowerWatts - set when the stored one
  // (the node's report) differs, at most once per MAX_SYNC_MS (the node
  // answers a refused value with the one it keeps - no write every tick).
  const MAX_SYNC_MS = 30_000;
  const maxSyncAt = new Map<string, number>();  // keyed `${processId}:${channelIndex}`
  async function syncBoardMax(processId: number, i: number, channel: any, values: Map<number, unknown>, now: number): Promise<void> {
    if (channel.maxDeviceId === undefined || !Number.isFinite(channel.maxPowerWatts)) return;
    const want = Math.round(channel.maxPowerWatts * 100) / 100;
    const stored = channel.maxStoredDeviceId !== undefined ? Number(values.get(channel.maxStoredDeviceId)) : NaN;
    if (Number.isFinite(stored) && Math.abs(stored - want) < 0.005) return;
    const key = `${processId}:${i}`;
    if (now - (maxSyncAt.get(key) ?? 0) < MAX_SYNC_MS) return;
    maxSyncAt.set(key, now);
    try {
      await apiClient.setDeviceAuto(channel.maxDeviceId, want);
    } catch (err) {
      logger.warn({ processId, channel: i, err }, "failed to set the light node's channel limit");
    }
  }
  const mainLastTarget = new Map<string, number>();  // same key - this process's own last-commanded target

  // Display scroll offset for the Warnings/Errors "бігуча стрічка"
  // (scrolling ticker) line - advances one character per tick.
  const displayScrollOffset = new Map<number, number>();

  // Test/Stop playback (AGENTS_TO_DO.md 2026-09-21, Test/Stop epic) -
  // `process.config`'s own `testRequest` is the ONLY channel from the
  // API (a different container, no shared memory) into this process -
  // same established pattern core's own Annunciator `testLevel`/
  // `testSlotIndex` already uses for a momentary test-button override.
  // `id` is a monotonic timestamp so this map can tell "a genuinely new
  // command arrived" from "config just hasn't changed since the last
  // tick" - a jsonb merge PATCH can only add/overwrite keys, never
  // clear `testRequest` back to undefined, so re-reading the SAME id
  // every tick is the normal steady state, not a signal.
  //
  // Seeded (not executed) on this orchestrator instance's first tick
  // per process - see section 4.6's own comment - so a `testRequest`
  // left in the persisted config by an earlier run is never replayed on
  // restart. `null` = "seeded, config had no testRequest at all".
  const lastHandledTestRequestId = new Map<number, number | null>();
  // One active test per process (Q3 answer - "тримав в голові і забув
  // записати... зупиняти попередню") - starting a new one always tears
  // down whichever is running first. `fastTimer` only exists for
  // "profile" kind (the accelerated virtual-clock walk needs its own
  // faster-than-1Hz cadence - see the big comment at its own start
  // site below); "template"/"liveSpectrum" are a single static write,
  // `stopTimer` alone reverts them. Resets cleanly (test just vanishes,
  // no explicit cleanup) on orchestrator restart, same stance as every
  // other in-memory Map here - acceptable for a short-lived preview
  // feature.
  const activeTest = new Map<
    number,
    {
      kind: "template" | "liveSpectrum" | "profile";
      label: string;
      // `templateId`/`profileType`/`profileId` - the raw identity of
      // whichever row this test targets (undefined for `liveSpectrum`,
      // which has no persisted id at all). Broadcast alongside `label`
      // in live-metrics SPECIFICALLY so a UI button can tell "is MY OWN
      // row the one running" by comparing ids, not by comparing display
      // text - two different rows can share a name, and a `profile`
      // test's own label only ever encoded its TYPE ("Testing
      // dailyCurve"), never which specific row, which would have made
      // every row of that type read as "active" at once.
      templateId?: number;
      profileType?: string;
      profileId?: number;
      startedAt: number;
      durationMs: number;
      fastTimer?: ReturnType<typeof setInterval>;
      stopTimer: ReturnType<typeof setTimeout>;
      lastTotals: { totalPowerW: number; plantPowerW: number; nonPlantPowerW: number };
    }
  >();

  // Writes one target Watts per main channel (same clamp/rounding the
  // normal per-tick AUTO/MANUAL write already does below), returns the
  // resulting totals for live-metrics - shared by both the static
  // (template/liveSpectrum) one-shot write and the profile kind's own
  // repeated fast-tick write.
  const writeTestTargets = async (mainChannels: any[], targets: number[]) => {
    let totalPowerW = 0;
    let plantPowerW = 0;
    let nonPlantPowerW = 0;
    for (let i = 0; i < mainChannels.length; i++) {
      const channel = mainChannels[i];
      if (!channel?.enabled || channel.targetDeviceId === undefined) continue;
      let targetW = targets[i] ?? 0;
      if (channel.maxPowerWatts !== undefined) targetW = Math.min(targetW, channel.maxPowerWatts);
      targetW = roundTargetW(targetW);
      await apiClient.setDeviceAuto(channel.targetDeviceId, targetW);
      totalPowerW += targetW;
      if (channel.isPlant) plantPowerW += targetW;
      else nonPlantPowerW += targetW;
    }
    return { totalPowerW, plantPowerW, nonPlantPowerW };
  };

  const stopTest = (processId: number) => {
    const existing = activeTest.get(processId);
    if (!existing) return;
    if (existing.fastTimer) clearInterval(existing.fastTimer);
    clearTimeout(existing.stopTimer);
    activeTest.delete(processId);
    // No revert-write here - the very next normal 1Hz tick (at most 1s
    // away) sees `activeTest` empty again and resumes its own normal
    // AUTO/MANUAL write loop on its own, same as it already does every
    // tick regardless of Test.

    // Forget this process's own grace-period bookkeeping (step 5's
    // `mainLastTarget`/`mainTargetChangedAt`) - a Test wrote every main
    // channel's target directly, bypassing both maps for its entire
    // duration, so whatever they still hold is from BEFORE the test
    // started. Left alone, the very next tick's `mainLastTarget.get(key)
    // !== targetW` check could see the resumed target happen to equal
    // that stale pre-test value (real wall-clock time barely moves
    // during a short Test) and conclude "target hasn't changed" - never
    // resetting the grace clock at all, even though `actualW` spent the
    // whole test chasing a compressed day's worth of targets and could
    // be anywhere now. Deleting both entries makes the existing check
    // see `undefined !== targetW` (always true) on the next tick,
    // giving every channel a full fresh grace window through the exact
    // same mechanism normal target changes already use - no new state,
    // no parallel code path.
    const prefix = `${processId}:`;
    for (const key of mainLastTarget.keys()) {
      if (key.startsWith(prefix)) mainLastTarget.delete(key);
    }
    for (const key of mainTargetChangedAt.keys()) {
      if (key.startsWith(prefix)) mainTargetChangedAt.delete(key);
    }
  };

  const startTest = async (
    processId: number,
    mainChannels: any[],
    whDay: number,
    templates: any[],
    req: {
      kind: "template" | "liveSpectrum" | "profile";
      templateId?: number;
      channelSpectrum?: number[];
      basePowerWatts?: number;
      profileType?: string;
      profileId?: number;
      // Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - Day Curves'
      // editor own Test row's spectrumTemplate selector, ONLY
      // meaningful when `profileType === "dailyCurve"` (dmctw.ts's own
      // `ComputeDmctwParams.spectrumOverrideId` comment) - pairs the
      // curve with a CHOSEN Spectrum Profile instead of the flat-
      // equal-split every other dailyCurve resolution still uses.
      spectrumOverrideId?: number;
      durationMs?: number;
    },
  ) => {
    // Fallback only - the UI always sends durationMs explicitly. Same
    // shared default the UI preselects (testPlayback.ts).
    const durationMs = req.durationMs ?? DEFAULT_TEST_DURATION_SEC * 1000;
    const startedAt = Date.now();

    if (req.kind === "template" || req.kind === "liveSpectrum") {
      // Static apply - ONE write, no repeating timer needed (the
      // target never changes for the rest of the test), `stopTimer`
      // alone reverts it when the duration elapses.
      let channelSpectrum: number[] | undefined;
      let basePowerWatts = 0;
      let label = "Test";
      if (req.kind === "template" && req.templateId !== undefined) {
        // Looked up from the SAME sorted-templates list section 4
        // below already fetches every tick for MANUAL's own cycling -
        // passed in by the caller rather than re-fetched here.
        const template = templates.find((t) => t.id === req.templateId);
        channelSpectrum = template?.channel_spectrum;
        basePowerWatts = template?.base_power_watts ?? 0;
        label = template?.name ?? "Test";
      } else if (req.kind === "liveSpectrum") {
        channelSpectrum = req.channelSpectrum;
        basePowerWatts = req.basePowerWatts ?? 0;
        label = "Live preview";
      }
      const targets = mainChannels.map((_, i) => ((channelSpectrum?.[i] ?? 0) / 100) * basePowerWatts);
      const lastTotals = await writeTestTargets(mainChannels, targets);
      const stopTimer = setTimeout(() => stopTest(processId), durationMs);
      activeTest.set(processId, {
        kind: req.kind,
        label,
        templateId: req.kind === "template" ? req.templateId : undefined,
        startedAt,
        durationMs,
        stopTimer,
        lastTotals,
      });
      return;
    }

    if (req.kind === "profile" && req.profileType !== undefined && req.profileId !== undefined) {
      // Accelerated virtual-clock playback (AGENTS_TO_DO.md 2026-09-21
      // - the platform's own shared orchestrator tick is a hardcoded
      // 1Hz, "якщо буде потрібний швидший період - буде вирішуватися
      // окремим кастомним сервісом" - THIS is that separate service,
      // scoped to only run while a test is active, so a whole
      // simulated day can visibly play out compressed into a handful
      // of real seconds instead of ~duration-in-seconds chunky jumps).
      // `dmctwRows` (1440 per-minute entries) fetched ONCE at test
      // start, not re-fetched every fast-tick.
      let dmctwRows: { channelWatts: number[] }[] = [];
      try {
        const overrideParam =
          req.spectrumOverrideId !== undefined ? `&spectrumOverrideId=${req.spectrumOverrideId}` : "";
        const dmctw = await apiClient.request<{ rows: { channelWatts: number[] }[] }>(
          `/dmctw?processId=${processId}&profileType=${req.profileType}&profileId=${req.profileId}&whDay=${whDay}${overrideParam}`,
        );
        dmctwRows = dmctw.rows;
      } catch (err) {
        logger.warn({ processId, err }, "failed to fetch DMCTW table for Test playback");
        return;
      }
      // Same cadence as firmware's own RAMP_STEP_MS (config.h) - no
      // point ticking faster than the physical ramp itself resolves.
      const TEST_TICK_MS = 50;
      const fastTimer = setInterval(() => {
        const elapsedMs = Date.now() - startedAt;
        const progress = Math.min(1, elapsedMs / durationMs);
        const minute = Math.min(1439, Math.floor(progress * 1440));
        const row = dmctwRows[minute];
        if (!row) return;
        writeTestTargets(mainChannels, row.channelWatts)
          .then((totals) => {
            const current = activeTest.get(processId);
            if (current) current.lastTotals = totals;
          })
          .catch((err) => logger.warn({ processId, err }, "Test playback write failed"));
      }, TEST_TICK_MS);
      const stopTimer = setTimeout(() => stopTest(processId), durationMs);
      activeTest.set(processId, {
        kind: "profile",
        label: `Testing ${req.profileType}`,
        profileType: req.profileType,
        profileId: req.profileId,
        startedAt,
        durationMs,
        fastTimer,
        stopTimer,
        lastTotals: { totalPowerW: 0, plantPowerW: 0, nonPlantPowerW: 0 },
      });
    }
  };

  // The devices by their roles on the light / panel node (lightDevices.ts -
  // the config holds no device ids), re-read when a device / node changes.
  const nodeRoles = createNodeRoleCache(apiClient, onEntityChange, QUIET_TTL_MS);
  // The templates list and the day's per-minute plan (DMCTW) - read when
  // they change, not every tick (nexus-edge iot PERF_PROD_2026-11-05.md:
  // each was a request a tick per light): the platform's cache (ctx.cachedRead)
  // keeps them until the light's config or programs change; a plan is the
  // day's - a new date is a new key.
  const PLAN_TABLES = ["processes", "light_templates", "light_programs", "power_curves", "weekly_profiles", "monthly_profiles", "yearly_profiles"];
  const templatesOf = (processId: number): Promise<any[]> =>
    cachedRead(`light-templates:${processId}`, PLAN_TABLES, () => apiClient.request(`/light-templates?processId=${processId}`));
  const planOf = (processId: number, date: string): Promise<{ rows: { channelWatts: number[] }[]; warning?: boolean }> =>
    cachedRead(`light-plan:${processId}:${date}`, PLAN_TABLES, () => apiClient.request(`/dmctw?processId=${processId}`));
  const configWithDevices = async (config: any) =>
    config?.lightNodeId === undefined || config?.panelNodeId === undefined
      ? config
      : withLightDevices(config, await nodeRoles(config.lightNodeId), await nodeRoles(config.panelNodeId));

  register("aquarium-light-control", async (process: any) => {
    const {
      lightNodeId,
      panelNodeId,
      lightHeartbeatDeviceId,
      panelHeartbeatDeviceId,
      mainChannels,
      externalChannels,
      messageGroupIds,
      powerTolerancePercent,
      powerErrorGraceSeconds,
      buttonIdleTimeoutMinutes,
      displayDeviceId,
      buzzerDeviceId,
      button1CounterDeviceId,
      button2ShortCounterDeviceId,
      button2LongCounterDeviceId,
      clearFaultsDeviceId,
    } = await configWithDevices(process.config);

    if (
      lightNodeId === undefined ||
      panelNodeId === undefined ||
      !Array.isArray(mainChannels) ||
      !Array.isArray(externalChannels)
    ) {
      logger.warn(
        { processId: process.id },
        "aquarium-light-control process is missing lightNodeId/panelNodeId/mainChannels/externalChannels",
      );
      return;
    }

    // One-shot commands (process_commands): "clearFaults" - a real board
    // clears every channel's latched fault (a new value each time - every
    // command reaches the node as a write).
    for (const command of process.commands ?? []) {
      let result: unknown = { ok: true };
      try {
        if (command.action !== "clearFaults") throw new Error(`unknown command ${command.action}`);
        if (clearFaultsDeviceId === undefined) throw new Error("the light node has no fault clearing (not a real board)");
        await apiClient.setDeviceAuto(clearFaultsDeviceId, command.id);
      } catch (err) {
        result = { error: err instanceof Error ? err.message : String(err) };
      }
      await apiClient.completeCommand(process.id, command.id, result).catch(() => undefined);
    }

    const tolerance = (powerTolerancePercent ?? 5) / 100;
    const graceMs = (powerErrorGraceSeconds ?? 5) * 1000;
    const idleTimeoutMs = (buttonIdleTimeoutMinutes ?? 5) * 60000;
    const now = Date.now();

    // The tick's single reads - the two heartbeats and the button counters
    // - in ONE batch request (were five GET /devices/:id a tick;
    // AGENTS_TO_DO.md 2026-10-16, the Raspberry budget).
    const singleIds = [lightHeartbeatDeviceId, panelHeartbeatDeviceId, button1CounterDeviceId, button2ShortCounterDeviceId, button2LongCounterDeviceId].filter(
      (id): id is number => typeof id === "number",
    );
    const singles = new Map<number, unknown>();
    if (singleIds.length > 0) {
      if (typeof apiClient.getDeviceValues === "function") {
        const { values } = await apiClient.getDeviceValues([...new Set(singleIds)]);
        for (const id of singleIds) if (values?.[id] && values[id].source !== "error") singles.set(id, values[id].value);
      } else {
        // an older core without the batch route
        await Promise.all(singleIds.map(async (id) => singles.set(id, (await apiClient.getDevice(id)).value)));
      }
    }

    // --- 1. Heartbeats for both physical nodes -------------------------
    const touchHeartbeat = async (
      nodeId: number,
      deviceId: number | undefined,
      lastSeen: Map<number, number>,
    ): Promise<void> => {
      if (deviceId === undefined) return;
      const value = Number(singles.get(deviceId));
      if (!Number.isFinite(value)) return;
      const previous = lastSeen.get(process.id);
      lastSeen.set(process.id, value);
      if (previous !== undefined && previous !== value) {
        await apiClient.touchNodeHeartbeats([nodeId]);
      }
    };
    await touchHeartbeat(lightNodeId, lightHeartbeatDeviceId, lastLightHeartbeat);
    await touchHeartbeat(panelNodeId, panelHeartbeatDeviceId, lastPanelHeartbeat);

    // --- 2. This process's own reactive WE condition (Config's own
    // message-group selection - "Блок вибору груп повідомленнь для
    // реакції на помилки") - single source of truth, reused below for
    // both the panel buzzer and the external-channel blink reaction.
    // `messageGroupIds` (AGENTS_TO_DO.md 2026-08-25 "cosmetic
    // improvements" - multi-select, was a single `messageGroupId`) - ORs
    // hasActiveError/hasActiveWarning across every selected group, so
    // reacting to more than one group's own WEM state at once means
    // "any of them", not "only the last one". ---
    let hasActiveError = false;
    let hasActiveWarning = false;
    // the groups' active levels (2026-10-14: real levels 1-4) - the buzzer's plan
    const errorLevels = new Set<number>();
    const warningLevels = new Set<number>();
    if (Array.isArray(messageGroupIds) && messageGroupIds.length > 0) {
      const groups = await apiClient.getMessageGroupsActiveState();
      for (const id of messageGroupIds) {
        const group = groups.find((g: any) => g.id === id);
        if (group?.hasActiveError) {
          hasActiveError = true;
          (group.errorLevels?.length ? group.errorLevels : [1]).forEach((l: number) => errorLevels.add(l));
        }
        if (group?.hasActiveWarning) {
          hasActiveWarning = true;
          (group.warningLevels?.length ? group.warningLevels : [1]).forEach((l: number) => warningLevels.add(l));
        }
      }
    }
    const weSignature = `${hasActiveError}:${hasActiveWarning}`;

    // --- 3. Button events - Button 1 (Auto+Mute), Button 2 (Manual
    // cycle, short/long press counted separately by firmware). --------
    const readCounter = async (deviceId: number | undefined): Promise<number | undefined> => {
      if (deviceId === undefined) return undefined;
      const value = Number(singles.get(deviceId));
      return Number.isFinite(value) ? value : undefined;
    };

    const button1Count = await readCounter(button1CounterDeviceId);
    const button2ShortCount = await readCounter(button2ShortCounterDeviceId);
    const button2LongCount = await readCounter(button2LongCounterDeviceId);

    const button1Pressed = changed(lastButton1Count, process.id, button1Count);
    const button2ShortPressed = changed(lastButton2ShortCount, process.id, button2ShortCount);
    const button2LongPressed = changed(lastButton2LongCount, process.id, button2LongCount);

    let mode = lightingMode.get(process.id) ?? "auto";
    let listMode = manualListMode.get(process.id) ?? "scheduled";
    let index = manualIndex.get(process.id) ?? 0;

    if (button1Pressed) {
      // "переводить режим освітлення в Auto і зупиняє сигнал зумера" -
      // both happen together, one press.
      mode = "auto";
      buzzerMuted.set(process.id, true);
      buzzerMutedSignature.set(process.id, weSignature);
    }

    if (button2ShortPressed || button2LongPressed) {
      lastButtonActivityAt.set(process.id, now);
    }

    if (button2ShortPressed) {
      if (mode === "auto") {
        // "Перше натискання - переводиться в Manual і виключає світло."
        mode = "manual";
        listMode = "scheduled";
        index = 0;
      } else {
        // Wrapped below, once the template count is known.
        index += 1;
      }
    }

    if (button2LongPressed) {
      // Beeps once (fire-and-forget, best-effort - may race with an
      // active WE alarm burst on the same physical buzzer, a known,
      // accepted limitation, not arbitrated here) and switches the
      // cycling list - "список темплейтів переключається на той, який
      // збережений в конфігурації (всі доступні темплейти по
      // алфавіту)... До попереднього списку не повертаємо."
      mode = "manual";
      listMode = "full";
      index = 0;
      if (buzzerDeviceId !== undefined) {
        apiClient.setDeviceAuto(buzzerDeviceId, true).catch(() => {});
        setTimeout(() => {
          apiClient.setDeviceAuto(buzzerDeviceId, false).catch(() => {});
        }, 200);
      }
    }

    // Idle-timeout auto-revert to Auto - "якщо ця кнопка не
    // натискається деякий час - освітлення переводимо в AUTO
    // автоматично" (default 5хв, config's own buttonIdleTimeoutMinutes).
    if (mode === "manual") {
      const lastActivity = lastButtonActivityAt.get(process.id) ?? now;
      if (now - lastActivity > idleTimeoutMs) {
        mode = "auto";
      }
    }

    // --- 4. Templates (for Manual mode's own cycling) -------------------
    // Own private route (plugins/aquarium-light-control/api.ts) via
    // apiClient's own generic request() escape hatch (AGENTS.md section
    // 31) - light_templates is this project's own CRUD entity, not part
    // of nexus-edge core's shared apiClient.
    const templates = await templatesOf(process.id);
    const sortedTemplates = [...templates].sort((a: any, b: any) => a.name.localeCompare(b.name));
    // "Scheduled" and "full" both resolve to the same list today - see
    // file header's own Scope note (no Program exists yet to define a
    // real "scheduled" subset).
    const activeList = sortedTemplates;
    if (activeList.length > 0) {
      index = ((index % (activeList.length + 1)) + (activeList.length + 1)) % (activeList.length + 1);
    } else {
      index = 0;
    }

    lightingMode.set(process.id, mode);
    manualListMode.set(process.id, listMode);
    manualIndex.set(process.id, index);

    const activeTemplate = mode === "manual" && index > 0 ? activeList[index - 1] : undefined;

    // Light power switch (Control tab, AGENTS_TO_DO.md 2026-09-27) -
    // persisted `process.config.lightOn` (default on). Off only silences
    // AUTO (no DMCTW output, reported as mode "off"); MANUAL and Test/Stop
    // keep working either way, by the user's own spec.
    const lightOn = process.config.lightOn !== false;
    const autoOff = mode === "auto" && !lightOn;

    // --- 4.6. Test/Stop playback (AGENTS_TO_DO.md 2026-09-21) - a
    // one-shot command arriving via `process.config.testRequest` (see
    // this file's own top-of-closure comment on `activeTest` for why
    // config, not a Map, is the only channel from the API's own
    // container). Detected by `id` changing - starting a NEW test
    // always tears down whichever one is currently running first (Q3
    // answer - single test per process, no multi-window arbitration).
    const testRequest = process.config.testRequest as
      | {
          id: number;
          action: "start" | "stop";
          kind?: "template" | "liveSpectrum" | "profile";
          templateId?: number;
          channelSpectrum?: number[];
          basePowerWatts?: number;
          profileType?: string;
          profileId?: number;
          spectrumOverrideId?: number;
          durationMs?: number;
        }
      | undefined;
    //
    // `testRequest` is persisted but `lastHandledTestRequestId` is not,
    // so on a fresh orchestrator (container restart) the last command
    // ever written - typically an old "start" - would otherwise read as
    // brand new and replay the whole Test (AGENTS_TO_DO.md 2026-09-25).
    // A Test is in-memory by design (`activeTest`'s own comment - a
    // restart simply ends it), so whatever the config holds at this
    // instance's first tick belongs to a previous run: adopt its id as
    // already handled instead of executing it. Only commands written
    // AFTER this point count as new.
    if (!lastHandledTestRequestId.has(process.id)) {
      lastHandledTestRequestId.set(process.id, testRequest?.id ?? null);
    } else if (testRequest && testRequest.id !== lastHandledTestRequestId.get(process.id)) {
      lastHandledTestRequestId.set(process.id, testRequest.id);
      stopTest(process.id);
      if (testRequest.action === "start" && testRequest.kind) {
        await startTest(process.id, mainChannels, process.config.whDay ?? 0, sortedTemplates, {
          kind: testRequest.kind,
          templateId: testRequest.templateId,
          channelSpectrum: testRequest.channelSpectrum,
          basePowerWatts: testRequest.basePowerWatts,
          profileType: testRequest.profileType,
          profileId: testRequest.profileId,
          spectrumOverrideId: testRequest.spectrumOverrideId,
          durationMs: testRequest.durationMs,
        });
      }
    }
    const runningTest = activeTest.get(process.id);

    // --- 4.5. DMCTW (AGENTS_TO_DO.md 2026-09-12/13, Seasons/profile-
    // hierarchy spec, execution plan step 8, the last step) - AUTO
    // mode's own per-minute per-channel target table, "what should
    // every channel's power be, right now, today" given whichever
    // profile is currently active on the process's own config
    // (`activeProfileType`/`activeProfileId`/`whDay`). Fetched fresh
    // every tick via this plugin's own private `/dmctw` route (same
    // `apiClient.request()` escape hatch already used for
    // `/light-templates` below - this file runs in the orchestrator's
    // own process, a different container entirely from the API's own
    // `dmctw.ts`, so it can't import that module directly). No local
    // caching - `dmctw.ts`'s own header comment explains why that's a
    // deliberate simplification at this project's actual scale (a
    // single aquarium, 1 tick/sec).
    //
    // Confirmed with the user before wiring this live (2026-09-13) -
    // no physical light-control hardware is connected yet (radio
    // components still on order), only the "Aquarium Light
    // Simulation" virtual devices, so flipping AUTO mode from its
    // previous permanent 0W stub to real DMCTW output is safe now.
    let dmctwRow: { channelWatts: number[] } | undefined;
    // Item 3 (AGENTS_TO_DO.md 2026-09-20) - `/dmctw`'s own `warning`
    // field (over-budget WHDAY OR the ACTIVE type+id's own
    // `has_conflict`, computed server-side in api.ts's own route) drives
    // this process's Status column via the same `setCritical`/
    // `syncMessages` convention below, just the less severe threshold.
    // Only meaningful in AUTO mode - MANUAL mode drives channels from a
    // flat `activeTemplate` lightProfile selection entirely outside the
    // Season hierarchy/WHDAY concept this warning is about, so it
    // always clears there rather than showing a stale AUTO-mode value.
    let profileWarning = false;
    // Server-local "now" (container TZ = host TZ from .env) - published
    // in live metrics below too, so the Control tab's time marker/HH:MM
    // show exactly the minute this tick computed output for, never the
    // browser's own clock or timezone.
    const nowDate = new Date();
    const minuteOfDay = nowDate.getHours() * 60 + nowDate.getMinutes();
    const serverDate = [nowDate.getFullYear(), nowDate.getMonth() + 1, nowDate.getDate()]
      .map((n) => String(n).padStart(2, "0"))
      .join("-");
    if (mode === "auto" && !autoOff && !runningTest) {
      try {
        const dmctw = await planOf(process.id, serverDate);
        dmctwRow = dmctw.rows[minuteOfDay];
        profileWarning = dmctw.warning ?? false;
      } catch (err) {
        logger.warn({ processId: process.id, err }, "failed to fetch DMCTW table for AUTO mode");
      }
    }

    // --- 5. Main channels - compute + write targets, check tolerance ---
    // While a Test is running, `startTest`'s own fast timer (or its
    // one-shot static write) owns every main-channel write directly -
    // this loop is SKIPPED entirely (totals/tolerance-checking below
    // read `runningTest.lastTotals` instead), same reasoning MANUAL
    // mode already established for `profileWarning` above: a Test is a
    // transient override, not real operational state, so grace-period/
    // tolerance error-checking pauses for its duration rather than
    // flagging the temporary target churn as a fault.
    let totalPowerW = 0;
    // Plant-channel power, tracked separately from the rest - the
    // grower's own signal for how much light the planted substrate is
    // actually getting, independent of accent/display channels
    // (`isPlant`, Main Channels settings table's own "Plant" toggle).
    let plantPowerW = 0;
    let nonPlantPowerW = 0;
    const errorEntries: { code: string; level: number; text: string }[] = [];
    const warningEntries: { code: string; level: number; text: string }[] = [];
    // a real board's latched faults - the Control tab lists them with the "clear" button
    const boardFaults: { channel: number; name: string; state: number }[] = [];

    if (runningTest) {
      totalPowerW = runningTest.lastTotals.totalPowerW;
      plantPowerW = runningTest.lastTotals.plantPowerW;
      nonPlantPowerW = runningTest.lastTotals.nonPlantPowerW;
    } else {
      // every channel's measured power in ONE batch read (core POST
      // /devices/values, nexus-edge AGENTS.md section 88) - not one EdgeX
      // round trip per channel per tick
      // - and a real board's channel states and stored limits with them
      const actualIds = mainChannels
        .filter((c: any) => c?.enabled)
        .flatMap((c: any) => [c.actualDeviceId, c.stateDeviceId, c.maxStoredDeviceId])
        .filter((id: unknown): id is number => id !== undefined);
      const actuals = new Map<number, unknown>();
      if (actualIds.length > 0 && typeof apiClient.getDeviceValues === "function") {
        const { values } = await apiClient.getDeviceValues(actualIds);
        for (const id of actualIds) if (values?.[id] && values[id].source !== "error") actuals.set(id, values[id].value);
      }
      for (let i = 0; i < mainChannels.length; i++) {
        const channel = mainChannels[i];
        if (!channel?.enabled || channel.targetDeviceId === undefined) continue;

        const spectrumPercent = activeTemplate?.channel_spectrum?.[i] ?? 0;
        const basePower = activeTemplate?.base_power_watts ?? 0;
        let targetW = 0;
        if (mode === "manual" && activeTemplate) {
          targetW = (spectrumPercent / 100) * basePower;
        } else if (mode === "auto" && dmctwRow) {
          targetW = dmctwRow.channelWatts[i] ?? 0;
        }
        if (channel.maxPowerWatts !== undefined) targetW = Math.min(targetW, channel.maxPowerWatts);
        // Round to 0.1W - `spectrumPercent/100 * basePower` (manual) and
        // dmctw.ts's own ratio-based distribution (auto) are both plain
        // floating-point division/multiplication with no rounding of
        // their own, so an unremarkable spectrum like 25% of a 3.7W base
        // writes a target device's `value` as a genuine 16-digit float
        // (e.g. 0.9259259259259031) - not a display bug, the stored value
        // itself is that noisy. Every OTHER Watts display in this plugin
        // already normalizes to one decimal for people to read
        // (`.toFixed(1)`); this is the one write path that never did,
        // so it round-trips the raw noise straight into the Devices
        // table's own unformatted Value column, and re-fires on every
        // tick as the noise itself shifts by float epsilon - reading as
        // a value that's both too long and constantly "blinking" even
        // when the real target hasn't meaningfully changed
        // (AGENTS_TO_DO.md, 2026-09-15 - "Довгі і блимають"). To 1 mW,
        // not 0.1 W: a 1 W channel would move in 10 % steps (2026-12-06).
        targetW = roundTargetW(targetW);

        // Grace-period clock keys off THIS process's own last-commanded
        // target (a local comparison, not a getDevice round trip before
        // every write) - what matters is "how long has it been since I
        // last changed my mind about this channel's target", not EdgeX's
        // own reported valueAuto, which should already agree with it.
        const key = `${process.id}:${i}`;
        if (mainLastTarget.get(key) !== targetW) {
          mainTargetChangedAt.set(key, now);
          mainLastTarget.set(key, targetW);
        }
        await apiClient.setDeviceAuto(channel.targetDeviceId, targetW);
        await syncBoardMax(process.id, i, channel, actuals, now);

        totalPowerW += targetW;
        if (channel.isPlant) plantPowerW += targetW;
        else nonPlantPowerW += targetW;

        // a real board's own verdict on the channel (its state code)
        const state = channel.stateDeviceId !== undefined ? Number(actuals.get(channel.stateDeviceId)) : NaN;
        const name = channel.name ?? `Channel ${i + 1}`;
        if (BOARD_FAULTS[state]) {
          // latched on the node until cleared - the tolerance check below says nothing more
          errorEntries.push({ code: `main_channel_${i}_fault`, level: 1, text: `${name}: ${BOARD_FAULTS[state]} - the node keeps it off` });
          boardFaults.push({ channel: i + 1, name, state });
          continue;
        }
        if (state === BOARD_NOT_CONFIGURED && targetW > 0) {
          errorEntries.push({ code: `main_channel_${i}_not_configured`, level: 1, text: `${name}: no power limit on the node - it stays off` });
          continue;
        }
        if (state === BOARD_LIMITED) {
          warningEntries.push({ code: `main_channel_${i}_limited`, level: 1, text: `${name}: held at the node's limit, below the target ${targetW.toFixed(1)}W` });
          continue;
        }

        if (channel.actualDeviceId === undefined) continue;
        const actualW = Number(
          actuals.has(channel.actualDeviceId)
            ? actuals.get(channel.actualDeviceId)
            : (await apiClient.getDevice(channel.actualDeviceId)).value,
        );
        if (!Number.isFinite(actualW)) continue;

        const changedAt = mainTargetChangedAt.get(key) ?? 0;
        if (now - changedAt < graceMs) continue; // still ramping, don't judge yet

        const belowTolerance = targetW > 0 && actualW < targetW * (1 - tolerance);
        if (belowTolerance) {
          errorEntries.push({
            code: `main_channel_${i}_power_error`,
            level: 1,
            text: `${channel.name ?? `Channel ${i + 1}`}: target ${targetW.toFixed(1)}W, actual ${actualW.toFixed(1)}W`,
          });
        }
      }
    }

    await apiClient.setCritical(process.id, errorEntries.length > 0);
    await apiClient.setWarning(process.id, profileWarning || warningEntries.length > 0);
    // every message of this process is about the aquarium's light service (subject - nexus-edge migrations/1690000000063)
    await apiClient.syncMessages(process.id, "error", errorEntries.map((m: any) => ({ ...m, subject: "light" })));
    await apiClient.syncMessages(process.id, "warning", warningEntries.map((m: any) => ({ ...m, subject: "light" })));

    // --- 6. External channels - WE blink reaction only, no template of
    // their own ("Для каналів Зовнішнього... немає зміни Потужності і
    // Співвідношення від Базової"). 100ms flash, once/sec. ---------------
    const blinkOn = now % 1000 < 100;
    for (const channel of externalChannels) {
      if (!channel?.enabled || channel.deviceId === undefined) continue;
      const shouldBlink = (hasActiveError && channel.errorReact) || (hasActiveWarning && channel.warningReact);
      const level = shouldBlink && blinkOn ? 100 : 0;
      apiClient.setDeviceAuto(channel.deviceId, level).catch(() => {});
    }

    // --- 7. Panel buzzer - mute holds until the WE signature changes ---
    if (buzzerDeviceId !== undefined) {
      const muted = buzzerMuted.get(process.id) ?? false;
      if (muted && buzzerMutedSignature.get(process.id) !== weSignature) {
        buzzerMuted.set(process.id, false);
      }
      if (buzzerMuted.get(process.id)) {
        silenceSoundOutput(process.id, buzzerDeviceId);
      } else {
        const messageLevels = await apiClient.getMessageLevels();
        // the aquarium's quiet hours: warnings silent, errors from a level
        const quiet = await aquariumQuietHours(process.node_id);
        const nowDate = new Date();
        const isQuiet = inQuietHours(quiet, nowDate.getHours() * 60 + nowDate.getMinutes());
        const plan = determineAlarmPlan(
          {
            error: [...errorLevels].filter((l) => !isQuiet || l >= (quiet?.errorsFromLevel ?? 1)),
            warning: isQuiet ? [] : [...warningLevels],
          },
          messageLevels,
        );
        await driveSoundOutput(process.id, buzzerDeviceId, plan);
      }
    }

    // --- 8. Panel display - process composes the whole text, firmware
    // just renders it (once its own CAN scheme exists - see
    // devices/nodes/aquarium-light-control/docs/wiring.md). Still
    // written every tick regardless, for the Devices UI's own sake and
    // for whenever the display does go physical. ------------------------
    if (displayDeviceId !== undefined) {
      const modeLabel = runningTest ? "TEST" : autoOff ? "OFF" : mode === "auto" ? "AUTO" : "MANUAL";
      const templateLabel = runningTest ? runningTest.label : (activeTemplate?.name ?? (mode === "manual" ? "OFF" : "-"));
      let line1 = `${modeLabel} ${templateLabel}`;
      let line2 = `${totalPowerW.toFixed(1)}W (P:${plantPowerW.toFixed(1)} N:${nonPlantPowerW.toFixed(1)})`;

      if (hasActiveError || hasActiveWarning) {
        const ticker = `${hasActiveError ? "ERROR" : "WARNING"} - ${errorEntries.map((e) => e.text).join("  ")}   `;
        const offset = (displayScrollOffset.get(process.id) ?? 0) % Math.max(ticker.length, 1);
        displayScrollOffset.set(process.id, offset + 1);
        line2 = (ticker + ticker).slice(offset, offset + 20);
      }

      apiClient.setDeviceAuto(displayDeviceId, `${line1}\n${line2}`).catch(() => {});
    }

    // --- 9. Live metrics for the UI's own Control tab
    // (AquariumLightControlPanel.jsx, nexus-edge core) - same
    // setMetrics/live-feed mechanism every other process kind's own
    // panel uses (resourceMonitor.ts, control-node's own process.ts),
    // just a differently-shaped payload (arbitrary JSON, no schema on
    // the API side - see routes/processes.ts's own /metrics route). ---
    await apiClient.setMetrics(process.id, {
      mode: runningTest ? "test" : autoOff ? "off" : mode,
      templateName: runningTest ? runningTest.label : (activeTemplate?.name ?? null),
      totalPowerW,
      plantPowerW,
      nonPlantPowerW,
      boardFaults,
      canClearFaults: clearFaultsDeviceId !== undefined,
      serverMinute: minuteOfDay,
      serverDate,
      // Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - lets every open
      // tab/window derive "is a test running, and is it running the
      // SAME target this particular row/button represents" purely from
      // this one push (Q3 answer - server-side state is the single
      // source of truth, multi-tab consistency comes for free from
      // reading it, no per-tab local state needed).
      test: runningTest
        ? {
            kind: runningTest.kind,
            label: runningTest.label,
            templateId: runningTest.templateId ?? null,
            profileType: runningTest.profileType ?? null,
            profileId: runningTest.profileId ?? null,
            startedAt: runningTest.startedAt,
            durationMs: runningTest.durationMs,
          }
        : null,
    });
  });
}

function changed(map: Map<number, number>, processId: number, value: number | undefined): boolean {
  if (value === undefined) return false;
  const previous = map.get(processId);
  map.set(processId, value);
  return previous !== undefined && previous !== value;
}

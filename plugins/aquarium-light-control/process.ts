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

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry/apiClient/logger/alarm-policy types live in nexus-edge's own orchestrator package, not importable here (see file header) - keeping this file dependency-free is the point, not a shortcut.
export default function registerAquariumLightControl(
  register: any,
  { apiClient, logger, determineAlarmPlan, driveSoundOutput, silenceSoundOutput }: any,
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
  const buzzerMuted = new Map<number, boolean>();
  const buzzerMutedSignature = new Map<number, string>();

  // Main-channel error grace period - when did each channel's own target
  // last change? (Node Aquarium Light.txt's own tolerance/grace-period
  // requirement - a channel ramping toward a fresh target must not be
  // flagged as an error just because it hasn't arrived yet.)
  const mainTargetChangedAt = new Map<string, number>();  // keyed `${processId}:${channelIndex}`
  const mainLastTarget = new Map<string, number>();  // same key - this process's own last-commanded target

  // Display scroll offset for the Warnings/Errors "бігуча стрічка"
  // (scrolling ticker) line - advances one character per tick.
  const displayScrollOffset = new Map<number, number>();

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
    } = process.config;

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

    const tolerance = (powerTolerancePercent ?? 5) / 100;
    const graceMs = (powerErrorGraceSeconds ?? 5) * 1000;
    const idleTimeoutMs = (buttonIdleTimeoutMinutes ?? 5) * 60000;
    const now = Date.now();

    // --- 1. Heartbeats for both physical nodes -------------------------
    const touchHeartbeat = async (
      nodeId: number,
      deviceId: number | undefined,
      lastSeen: Map<number, number>,
    ): Promise<void> => {
      if (deviceId === undefined) return;
      const device = await apiClient.getDevice(deviceId);
      const value = Number(device.value);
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
    if (Array.isArray(messageGroupIds) && messageGroupIds.length > 0) {
      const groups = await apiClient.getMessageGroupsActiveState();
      for (const id of messageGroupIds) {
        const group = groups.find((g: any) => g.id === id);
        if (group?.hasActiveError) hasActiveError = true;
        if (group?.hasActiveWarning) hasActiveWarning = true;
      }
    }
    const weSignature = `${hasActiveError}:${hasActiveWarning}`;

    // --- 3. Button events - Button 1 (Auto+Mute), Button 2 (Manual
    // cycle, short/long press counted separately by firmware). --------
    const readCounter = async (deviceId: number | undefined): Promise<number | undefined> => {
      if (deviceId === undefined) return undefined;
      const device = await apiClient.getDevice(deviceId);
      const value = Number(device.value);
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
    const templates = await apiClient.request<any[]>("/light-templates");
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
    if (mode === "auto") {
      try {
        const dmctw = await apiClient.request<{ rows: { channelWatts: number[] }[]; warning?: boolean }>("/dmctw");
        const nowDate = new Date();
        const minuteOfDay = nowDate.getHours() * 60 + nowDate.getMinutes();
        dmctwRow = dmctw.rows[minuteOfDay];
        profileWarning = dmctw.warning ?? false;
      } catch (err) {
        logger.warn({ processId: process.id, err }, "failed to fetch DMCTW table for AUTO mode");
      }
    }

    // --- 5. Main channels - compute + write targets, check tolerance ---
    let totalPowerW = 0;
    // Plant-channel power, tracked separately from the rest - the
    // grower's own signal for how much light the planted substrate is
    // actually getting, independent of accent/display channels
    // (`isPlant`, Main Channels settings table's own "Plant" toggle).
    let plantPowerW = 0;
    let nonPlantPowerW = 0;
    const errorEntries: { code: string; level: number; text: string }[] = [];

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
      // (AGENTS_TO_DO.md, 2026-09-15 - "Довгі і блимають").
      targetW = Math.round(targetW * 10) / 10;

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

      totalPowerW += targetW;
      if (channel.isPlant) plantPowerW += targetW;
      else nonPlantPowerW += targetW;

      if (channel.actualDeviceId === undefined) continue;
      const actualW = Number((await apiClient.getDevice(channel.actualDeviceId)).value);
      if (!Number.isFinite(actualW)) continue;

      const changedAt = mainTargetChangedAt.get(key) ?? 0;
      if (now - changedAt < graceMs) continue;  // still ramping, don't judge yet

      const belowTolerance = targetW > 0 && actualW < targetW * (1 - tolerance);
      if (belowTolerance) {
        errorEntries.push({
          code: `main_channel_${i}_power_error`,
          level: 1,
          text: `${channel.name ?? `Channel ${i + 1}`}: target ${targetW.toFixed(1)}W, actual ${actualW.toFixed(1)}W`,
        });
      }
    }

    await apiClient.setCritical(process.id, errorEntries.length > 0);
    await apiClient.setWarning(process.id, profileWarning);
    await apiClient.syncMessages(process.id, "error", errorEntries);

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
        const plan = determineAlarmPlan(
          {
            error: hasActiveError ? [1] : [],
            warning: hasActiveWarning ? [1] : [],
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
      const modeLabel = mode === "auto" ? "AUTO" : "MANUAL";
      const templateLabel = activeTemplate?.name ?? (mode === "manual" ? "OFF" : "-");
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
      mode,
      templateName: activeTemplate?.name ?? null,
      totalPowerW,
      plantPowerW,
      nonPlantPowerW,
    });
  });
}

function changed(map: Map<number, number>, processId: number, value: number | undefined): boolean {
  if (value === undefined) return false;
  const previous = map.get(processId);
  map.set(processId, value);
  return previous !== undefined && previous !== value;
}

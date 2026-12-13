/**
 * Aquarium modules' process kinds (AGENTS_TO_DO.md 2026-10-09) - one
 * plugin, several kinds, each in its own file:
 * - aquarium-simulation (simulation.ts) - the physics model playing the
 *   virtual nodes of one aquarium;
 * - aquarium-control (control.ts) - the base module's control loop;
 * - aquarium-co2-control (co2.ts) - pH-driven CO2 injection;
 * - aquarium-water-quality (waterQuality.ts) - chemistry probes;
 * - aquarium-nutrient-dosing (dosing.ts) - fertilizer channels.
 * Shared helpers: context.ts (topology by id/role), model.ts (physics).
 */

import { registerAquariumCo2Control } from "./co2.ts";
import { registerAquariumControl } from "./control.ts";
import { registerAquariumNutrientDosing } from "./dosing.ts";
import { registerAquariumSimulation } from "./simulation.ts";
import { useChangeEvents } from "./context.ts";
import { registerAquariumWaterQuality } from "./waterQuality.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- orchestrator types aren't importable from a plugin (see aquarium-light-control/process.ts header)
export default function registerAquariumProcesses(register: any, ctx: any): void {
  // caches dropped by change events (context.ts) - before any process registers
  useChangeEvents(ctx.onEntityChange);
  registerAquariumSimulation(register, ctx);
  registerAquariumControl(register, ctx);
  registerAquariumCo2Control(register, ctx);
  registerAquariumWaterQuality(register, ctx);
  registerAquariumNutrientDosing(register, ctx);
}

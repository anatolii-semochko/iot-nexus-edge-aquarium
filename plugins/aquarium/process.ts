/**
 * Aquarium modules' process kinds (AGENTS_TO_DO.md 2026-10-09) - one
 * plugin, several kinds, each in its own file:
 * - aquarium-simulation (simulation.ts) - the physics model playing the
 *   virtual nodes of one aquarium.
 * Shared helpers: context.ts (topology by id/role), model.ts (physics).
 */

import { registerAquariumSimulation } from "./simulation.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- orchestrator types aren't importable from a plugin (see aquarium-light-control/process.ts header)
export default function registerAquariumProcesses(register: any, ctx: any): void {
  registerAquariumSimulation(register, ctx);
}

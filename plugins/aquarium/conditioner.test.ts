import assert from "node:assert/strict";
import { test } from "node:test";
import { countWater, followMotion, type WaterLedger, type WaterMotion } from "./conditioner.ts";
import { evaluateSafety, safetyOf } from "./safety.ts";
import { withControlDefaults } from "./controlConfig.ts";

const run = (readings: [number, number][], rate = 2, volume = 800) => {
  let ledger: WaterLedger | null = null;
  let motion: WaterMotion | undefined;
  for (const [t, counter] of readings) {
    motion = followMotion(motion, counter, t);
    ledger = countWater(ledger, motion, rate, volume, t);
  }
  return ledger as WaterLedger | null;
};

test("the first reading owes nothing - the meter's past is not conditioned", () => {
  assert.equal(run([[0, 5000]])?.owedMl, 0);
});

test("a dose of 20 L is owed once the meter stands", () => {
  assert.equal(run([[0, 100], [60_000, 110], [120_000, 120]])?.owedMl, 0);
  assert.equal(run([[0, 100], [60_000, 110], [120_000, 120], [151_000, 120]])?.owedMl, 0.4);
});

test("a long filling by hand is conditioned on its way", () => {
  assert.equal(run([[0, 0], [60_000, 50], [120_000, 100]])?.owedMl, 2);
});

test("never more than one volume, a replaced meter starts anew", () => {
  assert.equal(run([[0, 0], [60_000, 100_000]])?.owedMl, 16);
  assert.deepEqual(run([[0, 500], [60_000, 3]]), { counterL: 3, owedMl: 0 });
});

test("water on the floor stops the fresh water, the pump only if chosen", () => {
  const verdict = (pump: boolean, leak: boolean | null) => evaluateSafety({ leak }, { control: withControlDefaults({ leak: { pump } }) });
  assert.deepEqual(safetyOf(verdict(false, true), "waterExchange").stop, ["leak"]);
  assert.deepEqual(safetyOf(verdict(false, true), "filtration").stop, []);
  assert.deepEqual(safetyOf(verdict(true, true), "filtration").stop, ["leak"]);
  assert.deepEqual(verdict(true, false).active, []);
  assert.deepEqual(verdict(true, null).active, []);
});

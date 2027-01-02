/**
 * A dosing channel that follows the fresh water (2027-01-02): a water conditioner against chlorine / chloramine
 * is needed per liter that came in, not per day. The fresh-water meter (role `fresh-water-counter`) counts the liters -
 * through the automatic valve or the hand tap alike - and the channel owes `mlPer100L` of each 100 of them. Pure - the
 * process (dosing.ts) reads the meter and runs the pump.
 */

// the water is given its conditioner once the meter stands this long (a dose has ended)...
export const WATER_SETTLE_MS = 30_000;
// ...or, while it still runs (filling by hand), each time this much has come in
export const WATER_STEP_L = 50;
// less than this is the meter's noise
export const WATER_MIN_L = 0.5;
// a shorter pump window is not exact - the amount waits for the next water (dilute the conditioner)
export const MIN_WINDOW_MS = 1000;

/** What a channel keeps between its turns. */
export interface WaterLedger {
  counterL: number; // the meter at the last liters counted
  owedMl: number;
}

/** The meter's movement over the turns, in memory. */
export interface WaterMotion {
  counterL: number;
  movedAt: number;
}

export const followMotion = (prev: WaterMotion | undefined, counterL: number, now: number): WaterMotion =>
  !prev || Math.abs(counterL - prev.counterL) > 0.01 ? { counterL, movedAt: now } : prev;

/**
 * The liters come in since the last turn turned into ml owed. A new channel, a replaced meter (the reading went down) -
 * counted from now on. Never more than the tank's volume is owed: after a long stop the channel must not overdose.
 */
export function countWater(ledger: WaterLedger | null, motion: WaterMotion, mlPer100L: number, volumeL: number, now: number): WaterLedger {
  const c = motion.counterL;
  if (!ledger || c < ledger.counterL - WATER_MIN_L) return { counterL: c, owedMl: 0 };
  const liters = c - ledger.counterL;
  const due = liters >= WATER_STEP_L || (liters >= WATER_MIN_L && now - motion.movedAt >= WATER_SETTLE_MS);
  if (!due) return ledger;
  return { counterL: c, owedMl: Math.min(ledger.owedMl + (liters * mlPer100L) / 100, (volumeL * mlPer100L) / 100) };
}

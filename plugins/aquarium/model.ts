/**
 * Aquarium physics model (AGENTS_TO_DO.md 2026-10-09, virtual aquarium) -
 * one per aquarium, pure: no I/O, no clock. `stepModel` advances the
 * state by dt seconds from the actuators' current states; `readSensors`
 * turns the state into what each sensor would report. The
 * aquarium-simulation process (simulation.ts) does the I/O around it.
 *
 * Accuracy goal (the user's): "works by eye, but with sense" - the
 * right cause and effect and plausible magnitudes, not a validated
 * model. Every rate below is per hour unless named otherwise, every
 * concentration in mg/L. Freshwater only (salinity 0).
 *
 * What drives what:
 * - temperature: heater, pump and light heat vs. losses to the room;
 * - O2: photosynthesis (light x plants x CO2 x nitrate) minus plant,
 *   fish and biofilter respiration, plus gas exchange at the surface
 *   (stronger with flow, much stronger with aeration);
 * - CO2: the mirror image, plus injection while the CO2 valve is open;
 *   pH from CO2 and KH (pH = 7 + log10(3 KH / CO2));
 * - EC / NO3 / NH4: fertilizer doses add, plants take up, fish excrete
 *   ammonium, the biofilter turns it into nitrate, the daily water
 *   change dilutes toward tap water;
 * - water level: fresh water in, overflow out (unless blocked), a leak,
 *   evaporation; two level switches read it;
 * - flow: pump power through a pump curve, the filter clogging slowly,
 *   the optional filter in line;
 * - CO2 storage: gas mass -> pressure (gas phase, ~linear); bubbles
 *   follow the valve with inertia;
 * - dosing: pump windows move liquid from the bottles into the tank;
 * - probes (pH, EC, NO3, NH4, DO) drift slowly until calibrated.
 */

export const FERTILIZER_CHANNELS = 5;

export interface Equipment {
  volumeL: number;
  surfaceLengthCm: number;
  surfaceWidthCm: number;
  // water column from the surface down to the substrate (information for
  // now - the dashboard's Aquarium tab, 2026-10-11)
  waterDepthCm: number;
  heaterWatts: number;
  pumpMaxLph: number;
  co2StorageL: number;
  co2FullBar: number;
  co2MinBar: number;
  bottleMl: number;
  // per fertilizer channel (the dashboard's Service -> Profile); null / missing
  // = bottleMl
  bottlesMl?: (number | null)[];
  // electric power, for the energy statistics (the heater's is heaterWatts)
  pumpWatts: number; // circulation pump at 100 %
  aeratorWatts: number;
  uvWatts: number;
  dosingPumpWatts: number; // one fertilizer pump while it runs
  // the CO2 storage (AGENTS_TO_DO.md 2026-10-13/16): "gas" - cylinders up
  // to ~30 bar without a liquid phase, the pressure falls with what is left
  // (the days-left estimate relies on it); "liquid" - a high-pressure
  // cylinder: the pressure is the vapour pressure of CO2 at the room's
  // temperature (~57 bar at 20 C) while liquid is left, then falls - what
  // is left comes from the mass used (the bubbles), not the pressure.
  // For "liquid" `co2FullBar` is the Cylinder gauge's top only.
  co2StorageType: "gas" | "liquid";
  co2FillKg: number; // liquid: the CO2 in a full cylinder, kg
  co2BubbleMg: number; // liquid: CO2 one counted bubble takes from the cylinder, mg
  // TODO (AGENTS_TO_DO.md 2026-10-16, item 14 - deferred): a cylinder scale
  // (a mass sensor under the cylinder) - the CO2 left by weight, more exact
  // than the bubbles x co2BubbleMg estimate; when such a device exists, its
  // reading replaces the estimate (co2.ts `usedKg`).
}

export interface Biology {
  plantsPercent: number;
  fishSmall: number;
  fishMedium: number;
  fishLarge: number;
  biofilterL: number;
}

// Simulation-only parameters - the "real world" the virtual nodes live
// in. Never read by a control process.
export interface SimParams {
  roomTempMin: number;
  roomTempMax: number;
  tapEc: number;
  tapNo3: number;
  kh: number;
  co2InjectMgPerH: number;
  bubblesPerMin: number;
  freshWaterLpm: number;
  supplyBar: number;
  dosingMlPerSec: number[];
  // Per fertilizer channel: what one ml adds to the tank.
  fertilizers: { no3MgPerMl: number; ecPerMlPerL: number }[];
  clogPerDay: number;
  // a filter's efficiency (Profile: low / middle / high) as a factor on its media volume
  filterEfficiency: Record<string, number>;
  // the media volume of a filter whose volume the profile leaves empty
  filterDefaultL: number;
}

/** A fertilizer channel's bottle size (ml): its own, else the common one. */
export function bottleCapacityMl(eq: Partial<Equipment>, channel: number): number {
  const own = eq.bottlesMl?.[channel];
  return typeof own === "number" && own > 0 ? own : (eq.bottleMl ?? DEFAULT_EQUIPMENT.bottleMl);
}

export const DEFAULT_EQUIPMENT: Equipment = {
  volumeL: 450,
  surfaceLengthCm: 150,
  surfaceWidthCm: 60,
  waterDepthCm: 50,
  heaterWatts: 200,
  pumpMaxLph: 2400,
  co2StorageL: 100,
  co2FullBar: 30,
  co2MinBar: 2,
  bottleMl: 2000,
  pumpWatts: 50,
  aeratorWatts: 6,
  uvWatts: 11,
  dosingPumpWatts: 4,
  co2StorageType: "gas",
  co2FillKg: 2,
  // the simulation's own bubble: co2InjectMgPerH / 70 % reactor efficiency / (bubblesPerMin * 60)
  co2BubbleMg: 2,
};

// T8 (AGENTS_TO_DO.md): an empty Biology section runs on these, marked
// "simulation defaults" in the UI.
export const DEFAULT_BIOLOGY: Biology = {
  plantsPercent: 50,
  fishSmall: 20,
  fishMedium: 0,
  fishLarge: 0,
  biofilterL: 9,
};

export const DEFAULT_SIM_PARAMS: SimParams = {
  roomTempMin: 20,
  roomTempMax: 24,
  tapEc: 300,
  tapNo3: 5,
  kh: 4,
  co2InjectMgPerH: 5000,
  bubblesPerMin: 60,
  freshWaterLpm: 8,
  supplyBar: 3,
  dosingMlPerSec: [1.0, 1.05, 0.95, 1.0, 1.1],
  fertilizers: [
    { no3MgPerMl: 50, ecPerMlPerL: 250 }, // N
    { no3MgPerMl: 0, ecPerMlPerL: 200 }, // P
    { no3MgPerMl: 0, ecPerMlPerL: 300 }, // K
    { no3MgPerMl: 0, ecPerMlPerL: 80 }, // Fe
    { no3MgPerMl: 0, ecPerMlPerL: 120 }, // Micro
  ],
  clogPerDay: 0.005,
  filterEfficiency: { low: 0.6, middle: 1, high: 1.4 },
  filterDefaultL: 1,
};

// Faults the Simulation tab can inject (S2). `dosing*` are per channel.
export interface Faults {
  waterTempSensor?: boolean;
  roomTempSensor?: boolean;
  flowSensor?: boolean;
  phSensor?: boolean;
  doSensor?: boolean;
  pumpJammed?: boolean;
  heaterStuckOn?: boolean;
  overflowBlocked?: boolean;
  leak?: boolean;
  noFreshWater?: boolean;
  freshValveLeak?: boolean;
  co2ValveStuckOpen?: boolean;
  co2RegulatorDrift?: boolean;
  biofilterCrash?: boolean;
  dosingPumpJammed?: boolean[];
  dosingHoseClogged?: boolean[];
}

export interface Inputs {
  heaterOn: boolean;
  aerationOn: boolean;
  uvOn: boolean;
  pumpPowerCmd: number; // %
  freshValveOpen: boolean;
  co2ValveOpen: boolean;
  dosingRunning: boolean[];
  lightWatts: number; // total light power on the tank
  optionalFilterIn: boolean;
  hourOfDay: number; // local, fractional - for the room temperature
  // the effective media volume (L) of the internal filters running now
  // (their relays on; volume x efficiency) - Service -> Profile -> Filters
  internalBiofilterL?: number;
}

export interface ModelState {
  waterTemp: number;
  o2: number;
  co2: number;
  kh: number;
  ec: number;
  no3: number;
  nh4: number;
  bloom: number; // 0..1 bacterial/algae bloom ("biological explosion")
  pumpPower: number; // actual %, ramps toward the command
  clog: number; // 0..1 biofilter clogging
  levelExcessL: number; // vs. the overflow edge; <0 below it
  freshTotalL: number;
  co2GasKg: number;
  bubbleRate: number; // bubbles/min, actual (inertial)
  bubbleCount: number;
  bottleMl: number[];
  // A bottle holding water (calibrations are done with water - answer 20):
  // dosing from it adds nothing to the tank.
  bottleWater: boolean[];
  // Probe drift (raw reading minus truth) - grows until calibrated.
  drift: { ph: number; ec: number; no3: number; nh4: number; doSat: number };
  // What of the people's records the model has already taken in: the
  // last manual test id, the last calibration time per probe.
  // `testAt` - per parameter, the newest applied test's time (ms; absent in a state saved before 2026-11-06)
  sync: { testId: number; testAt?: Record<string, number>; calibrations: Record<string, string> };
  // A probe taken out of the tank into a calibration solution (a
  // calibration wizard step): it reads the solution's value + its drift.
  probeInSolution: Record<string, number | null>;
}

const CO2_BACKGROUND = 2.5; // mg/L a degassed tank still holds (respiration, decay)
const R_CO2 = 188.9; // J/(kg K)
const WATER_HEAT_CAPACITY = 4186; // J/(kg K), 1 L ~ 1 kg

export function co2FullKg(eq: Equipment): number {
  if (eq.co2StorageType === "liquid") return eq.co2FillKg;
  return (eq.co2FullBar * 1e5 * (eq.co2StorageL / 1000)) / (R_CO2 * 293);
}

/** The vapour pressure of CO2, bar, at `tempC` (fitted 0-31 C: 34.9 bar at 0, 57.3 at 20, 64.3 at 25). */
export function co2VapourBar(tempC: number): number {
  return 34.85 * Math.exp(0.0249 * Math.min(31, tempC));
}

/**
 * The cylinder's pressure, bar: a gas cylinder - in proportion to what is
 * left; a liquid one - the vapour pressure while liquid is left (more CO2
 * than the cylinder's volume holds as gas at it), then the gas law.
 */
export function co2CylinderBar(eq: Equipment, kg: number, tempC: number): number {
  if (eq.co2StorageType !== "liquid") return (kg / co2FullKg(eq)) * eq.co2FullBar;
  const T = tempC + 273.15;
  const vapour = co2VapourBar(tempC);
  const gasOnlyKg = (vapour * 1e5 * (eq.co2StorageL / 1000)) / (R_CO2 * T);
  return kg >= gasOnlyKg ? vapour : (kg * R_CO2 * T) / (eq.co2StorageL / 1000) / 1e5;
}

export function initialState(eq: Equipment, sim: SimParams): ModelState {
  return {
    waterTemp: 25,
    o2: o2Saturation(25) * 0.92,
    co2: CO2_BACKGROUND + 0.5,
    kh: sim.kh,
    ec: 420,
    no3: 15,
    nh4: 0.02,
    bloom: 0,
    pumpPower: 0,
    clog: 0.05,
    levelExcessL: 0,
    freshTotalL: 0,
    co2GasKg: co2FullKg(eq) * 0.9,
    bubbleRate: 0,
    bubbleCount: 0,
    bottleMl: Array.from({ length: FERTILIZER_CHANNELS }, (_, i) => bottleCapacityMl(eq, i) * 0.8),
    bottleWater: Array.from({ length: FERTILIZER_CHANNELS }, () => false),
    drift: { ph: 0, ec: 0, no3: 0, nh4: 0, doSat: 0 },
    sync: { testId: 0, calibrations: {} },
    probeInSolution: {},
  };
}

/** Dissolved-oxygen saturation of fresh water at sea level, mg/L (Benson-Krause polynomial fit). */
export function o2Saturation(tempC: number): number {
  const t = tempC;
  return 14.652 - 0.41022 * t + 0.007991 * t * t - 0.000077774 * t * t * t;
}

export function phOf(co2: number, kh: number): number {
  return 7 + Math.log10((3 * kh) / Math.max(co2, 0.1));
}

export function roomTemperature(sim: SimParams, hourOfDay: number): number {
  const mid = (sim.roomTempMin + sim.roomTempMax) / 2;
  const amp = (sim.roomTempMax - sim.roomTempMin) / 2;
  // warmest at 15:00, coolest at 03:00
  return mid + amp * Math.sin((2 * Math.PI * (hourOfDay - 9)) / 24);
}

/** Pump curve: flow fraction for a power %, before clogging/filters. Stalls below 12 %. */
export function pumpCurve(powerPercent: number): number {
  if (powerPercent <= 12) return 0;
  return Math.pow((Math.min(powerPercent, 100) - 12) / 88, 0.75);
}

export interface Derived {
  flowLph: number;
  roomTemp: number;
  supplyBar: number;
  freshInflowLpm: number;
  co2Bar: number;
  o2Sat: number;
  ph: number;
  pumpCurrentMa: number[];
  dosingMlPerSec: number[];
  photosynthesis: number; // mg O2/L/h
}

export function derive(
  state: ModelState,
  inputs: Inputs,
  eq: Equipment,
  bio: Biology,
  sim: SimParams,
  faults: Faults,
): Derived {
  const dry = state.levelExcessL < -40; // pump intake above water
  const flowLph =
    faults.pumpJammed || dry
      ? 0
      : eq.pumpMaxLph * pumpCurve(state.pumpPower) * (1 - state.clog) * (inputs.optionalFilterIn ? 0.7 : 1);
  const supplyBar = faults.noFreshWater ? 0 : sim.supplyBar - (inputs.freshValveOpen ? 0.4 : 0);
  const valveFlowing = inputs.freshValveOpen || faults.freshValveLeak;
  const freshInflowLpm =
    supplyBar > 0.5 && valveFlowing
      ? (inputs.freshValveOpen ? sim.freshWaterLpm : 0.3) * Math.sqrt(supplyBar / sim.supplyBar)
      : 0;
  const roomTemp = roomTemperature(sim, inputs.hourOfDay);
  const co2Bar = co2CylinderBar(eq, state.co2GasKg, roomTemp);
  const dosingMlPerSec = inputs.dosingRunning.map((running, i) => {
    if (!running || state.bottleMl[i] <= 0 || faults.dosingPumpJammed?.[i]) return 0;
    return (sim.dosingMlPerSec[i] ?? 1) * (faults.dosingHoseClogged?.[i] ? 0.3 : 1);
  });
  const pumpCurrentMa = inputs.dosingRunning.map((running, i) => {
    if (!running) return 0;
    if (faults.dosingPumpJammed?.[i]) return 420;
    if (state.bottleMl[i] <= 0) return 120; // running dry
    return faults.dosingHoseClogged?.[i] ? 260 : 180;
  });
  return {
    flowLph,
    roomTemp,
    supplyBar,
    freshInflowLpm,
    co2Bar,
    o2Sat: (state.o2 / o2Saturation(state.waterTemp)) * 100,
    ph: phOf(state.co2, state.kh),
    pumpCurrentMa,
    dosingMlPerSec,
    photosynthesis: photosynthesis(state, inputs, eq, bio),
  };
}

function photosynthesis(state: ModelState, inputs: Inputs, eq: Equipment, bio: Biology): number {
  const plants = bio.plantsPercent / 100;
  const light = Math.min(1, inputs.lightWatts / (0.25 * eq.volumeL));
  const co2 = Math.min(1.2, state.co2 / (state.co2 + 10) / (30 / 40));
  const nutrients = Math.min(1, state.no3 / 5);
  return 0.6 * plants * light * co2 * nutrients;
}

const MAX_SUBSTEP_S = 10;

/** Advances `state` in place by `dt` seconds. */
export function stepModel(
  state: ModelState,
  dt: number,
  inputs: Inputs,
  eq: Equipment,
  bio: Biology,
  sim: SimParams,
  faults: Faults,
): void {
  let left = dt;
  while (left > 0) {
    const h = Math.min(left, MAX_SUBSTEP_S);
    substep(state, h, inputs, eq, bio, sim, faults);
    left -= h;
  }
}

function substep(
  s: ModelState,
  dtS: number,
  inputs: Inputs,
  eq: Equipment,
  bio: Biology,
  sim: SimParams,
  faults: Faults,
): void {
  const hours = dtS / 3600;
  const V = eq.volumeL;
  const areaM2 = (eq.surfaceLengthCm * eq.surfaceWidthCm) / 1e4;
  const d = derive(s, inputs, eq, bio, sim, faults);

  // --- pump: firmware-style ramp toward the command, 10 %/s
  const target = Math.max(0, Math.min(100, inputs.pumpPowerCmd));
  const ramp = 10 * dtS;
  s.pumpPower = Math.abs(target - s.pumpPower) <= ramp ? target : s.pumpPower + Math.sign(target - s.pumpPower) * ramp;
  const flowFraction = eq.pumpMaxLph > 0 ? d.flowLph / eq.pumpMaxLph : 0;

  // --- temperature
  const heaterW = inputs.heaterOn || faults.heaterStuckOn ? eq.heaterWatts : 0;
  const pumpW = eq.pumpWatts * Math.pow(s.pumpPower / 100, 2);
  const lossWPerK = 6 + 8 * areaM2;
  const heatW = heaterW + 0.3 * pumpW + 0.1 * inputs.lightWatts - lossWPerK * (s.waterTemp - d.roomTemp);
  s.waterTemp += (heatW * dtS) / (V * WATER_HEAT_CAPACITY);

  // --- gas exchange coefficients (1/h)
  const kL = 0.04 + 0.16 * flowFraction; // m/h, surface agitation by the return flow
  const kLaO2 = (kL * areaM2) / (V / 1000) + (inputs.aerationOn ? 1.0 : 0);
  const kLaCo2 = 0.9 * kLaO2;

  // --- biology (mg/L/h)
  const tempFactor = Math.pow(2, (s.waterTemp - 25) / 10);
  const P = photosynthesis(s, inputs, eq, bio);
  const plantResp = 0.08 * (bio.plantsPercent / 100) * tempFactor;
  const fishO2 = ((bio.fishSmall * 0.6 + bio.fishMedium * 3 + bio.fishLarge * 15) * tempFactor) / V;
  const bloomFactor = 1 + 3 * s.bloom;
  // the bio-filter works with the flow through it (full from a third of the
  // pump's maximum), the internal filters while their pumps run
  const workingBioL = bio.biofilterL * Math.min(1, flowFraction * 3) + (inputs.internalBiofilterL ?? 0);
  const biofilterO2 = (workingBioL * 1.5 * tempFactor * bloomFactor) / V;
  const respiration = plantResp + fishO2 + biofilterO2;

  const o2Sat = o2Saturation(s.waterTemp);
  s.o2 += (P - respiration + kLaO2 * (o2Sat - s.o2)) * hours;
  s.o2 = Math.max(0, s.o2);

  // --- CO2 storage + bubbles (inertia: ~40 s to start, ~60 s to stop)
  const co2Bar = d.co2Bar;
  const valveOpen = inputs.co2ValveOpen || Boolean(faults.co2ValveStuckOpen);
  const bubbleTarget =
    valveOpen && co2Bar > eq.co2MinBar ? sim.bubblesPerMin * (faults.co2RegulatorDrift ? 1.8 : 1) : 0;
  const tau = bubbleTarget > s.bubbleRate ? 40 : 60;
  s.bubbleRate += (bubbleTarget - s.bubbleRate) * (1 - Math.exp(-dtS / tau));
  if (s.bubbleRate < 0.05 && bubbleTarget === 0) s.bubbleRate = 0;
  s.bubbleCount += (s.bubbleRate * dtS) / 60;
  const injectMgPerH = sim.bubblesPerMin > 0 ? (sim.co2InjectMgPerH * s.bubbleRate) / sim.bubblesPerMin : 0;
  s.co2GasKg = Math.max(0, s.co2GasKg - (injectMgPerH / 0.7) * 1e-6 * hours); // reactor ~70 % efficient

  s.co2 +=
    (injectMgPerH / V - 1.375 * P + 1.375 * respiration - kLaCo2 * (s.co2 - CO2_BACKGROUND)) * hours;
  s.co2 = Math.max(0.1, s.co2);

  // --- water: fresh water in, overflow/leak/evaporation out
  const inflowL = d.freshInflowLpm * (dtS / 60);
  s.freshTotalL += inflowL;
  s.levelExcessL += inflowL;
  s.levelExcessL -= 0.1 * hours; // evaporation ~2.4 L/day
  if (faults.leak) s.levelExcessL -= 30 * hours;
  if (!faults.overflowBlocked && s.levelExcessL > 0) {
    s.levelExcessL -= Math.min(s.levelExcessL, 600 * hours);
  }
  const dilution = inflowL / V; // fraction of tank water replaced this step (overflow takes tank water)

  // --- dosing
  const dosedMl = d.dosingMlPerSec.map((rate, i) => {
    const ml = Math.min(rate * dtS, s.bottleMl[i]);
    s.bottleMl[i] -= ml;
    return ml;
  });

  // --- nitrogen cycle, EC
  const fishNh4 = ((bio.fishSmall * 0.05 + bio.fishMedium * 0.25 + bio.fishLarge * 1.2) * tempFactor) / V;
  const nitrifyRate = ((5.5 * workingBioL) / V) * (faults.biofilterCrash ? 0.05 : 1) * tempFactor;
  const nitrified = nitrifyRate * s.nh4;
  const plantNh4 = (0.2 * P * s.nh4) / (s.nh4 + 0.1);
  s.nh4 += (fishNh4 + 0.02 * s.bloom - nitrified - plantNh4) * hours;
  s.nh4 = Math.max(0, s.nh4);

  const plantNo3 = 0.5 * P;
  s.no3 += (3.4 * nitrified - plantNo3) * hours;
  s.ec += (20 * fishNh4 - 4 * P) * hours; // fish waste adds salts, plants take nutrients up
  dosedMl.forEach((ml, i) => {
    const fert = sim.fertilizers[i];
    if (!fert || ml <= 0 || s.bottleWater?.[i]) return;
    s.no3 += (fert.no3MgPerMl * ml) / V;
    s.ec += (fert.ecPerMlPerL * ml) / V;
  });
  s.no3 += dilution * (sim.tapNo3 - s.no3);
  s.ec += dilution * (sim.tapEc - s.ec);
  s.no3 = Math.max(0, s.no3);
  s.ec = Math.max(0, s.ec);
  s.co2 += dilution * (CO2_BACKGROUND - s.co2);

  // --- bloom decays, faster with UV and the optional filter in line
  const bloomDecay = 0.02 + (inputs.uvOn ? 0.15 : 0) + (inputs.optionalFilterIn ? 0.1 : 0); // per day
  s.bloom = Math.max(0, s.bloom - (bloomDecay * hours) / 24);

  // --- filter clogging (faster during a bloom)
  if (d.flowLph > 0) s.clog = Math.min(0.95, s.clog + (sim.clogPerDay * (1 + 5 * s.bloom) * hours) / 24);

  // --- probe drift (per day): pH +0.01, EC +2, NO3 +0.2, NH4 +0.005, DO -0.3 %
  const days = hours / 24;
  s.drift.ph += 0.01 * days;
  s.drift.ec += 2 * days;
  s.drift.no3 += 0.2 * days;
  s.drift.nh4 += 0.005 * days;
  s.drift.doSat -= 0.3 * days;
}

export interface SensorReadings {
  [role: string]: number | boolean;
}

// A failed sensor reports an impossible value (documented for the
// control processes: they range-check every reading).
export const FAILED = { temperature: -127, flow: -1, ph: 0, do: -1 } as const;

/** What each sensor role of the aquarium's nodes reports right now. `noise()` returns N(0,1). */
export function readSensors(
  s: ModelState,
  inputs: Inputs,
  eq: Equipment,
  bio: Biology,
  sim: SimParams,
  faults: Faults,
  noise: () => number,
): SensorReadings {
  const d = derive(s, inputs, eq, bio, sim, faults);
  const r = (v: number, step: number) => Math.round(v / step) * step;
  const out: SensorReadings = {
    "water-temperature": faults.waterTempSensor ? FAILED.temperature : r(s.waterTemp + 0.02 * noise(), 0.01),
    "room-temperature": faults.roomTempSensor ? FAILED.temperature : r(d.roomTemp + 0.05 * noise(), 0.01),
    "circulation-flow": faults.flowSensor ? FAILED.flow : r(Math.max(0, d.flowLph * (1 + 0.005 * noise())), 1),
    "level-high": s.levelExcessL > 3,
    "level-low": s.levelExcessL > -15,
    // the water of the "leak" fault runs onto the floor
    leak: Boolean(faults.leak),
    "fresh-water-counter": r(s.freshTotalL, 0.01),
    "fresh-water-pressure": r(Math.max(0, d.supplyBar + 0.03 * noise()), 0.01),
    ph: faults.phSensor ? FAILED.ph : r(d.ph + s.drift.ph + 0.01 * noise(), 0.01),
    "ph-temperature": r(s.waterTemp + 0.05 + 0.03 * noise(), 0.01),
    "cylinder-pressure": r(Math.max(0, d.co2Bar + 0.03 * noise()), 0.01),
    "bubble-counter": Math.floor(s.bubbleCount),
    "do-saturation": faults.doSensor ? FAILED.do : r(d.o2Sat + s.drift.doSat + 0.4 * noise(), 0.1),
    "do-concentration": faults.doSensor
      ? FAILED.do
      : r((s.o2 * (d.o2Sat + s.drift.doSat)) / Math.max(d.o2Sat, 1) + 0.03 * noise(), 0.01), // same probe, same drift
    conductivity: r(s.ec + s.drift.ec + 2 * noise(), 1),
    nitrate: r(Math.max(0, s.no3 + s.drift.no3 + 0.3 * noise()), 0.1),
    ammonium: r(Math.max(0, s.nh4 + s.drift.nh4 + 0.004 * noise()), 0.001),
  };
  // probes in a calibration solution read it (+ drift + noise) instead of the tank
  const inSolution = s.probeInSolution ?? {};
  const solution: [string, string, number, number][] = [
    ["ph", "ph", s.drift.ph, 0.01],
    ["ec", "conductivity", s.drift.ec, 2],
    ["no3", "nitrate", s.drift.no3, 0.3],
    ["nh4", "ammonium", s.drift.nh4, 0.004],
    ["do", "do-saturation", s.drift.doSat, 0.4],
  ];
  for (const [probe, role, drift, sd] of solution) {
    const v = inSolution[probe];
    if (typeof v === "number") out[role] = r(Math.max(0, v + drift + sd * noise()), sd >= 1 ? 1 : sd >= 0.1 ? 0.1 : 0.001);
  }
  for (let i = 0; i < FERTILIZER_CHANNELS; i++) {
    const f = Math.max(0, Math.min(1, s.bottleMl[i] / bottleCapacityMl(eq, i)));
    out[`bottle-${i + 1}-level`] = Math.round(300 + 3400 * Math.pow(f, 0.85) + 4 * noise());
    out[`pump-${i + 1}-current`] = d.pumpCurrentMa[i] > 0 ? r(d.pumpCurrentMa[i] + 6 * noise(), 1) : 0;
  }
  return out;
}

const DRIFT_KEY: Record<string, keyof ModelState["drift"]> = { ph: "ph", ec: "ec", no3: "no3", nh4: "nh4", do: "doSat" };

/**
 * Takes in people's records: a manual test is the truth at that moment
 * (KH, NO3, NH4 set directly; pH sets CO2 through KH), a probe
 * calibration removes that probe's drift. `tests` = rows newer than
 * `sync.testId`, in the order they were measured; only a test measured
 * after the newest one of its parameter applied and within TEST_TRUTH_MS of `now` sets the
 * water - a test entered for the past (yesterday's, the demo's seeded
 * history) is not the water now (2026-11-06).
 */
const TEST_TRUTH_MS = 86_400_000;

export function applyRecords(
  s: ModelState,
  tests: { id: number; parameter: string; value: number; tested_at?: string }[],
  calibrations: { probe: string; calibrated_at: string }[],
  now: number = Date.now(),
): void {
  const at = (t: { id: number; tested_at?: string }) => (t.tested_at ? Date.parse(t.tested_at) : now);
  const fresh = tests.filter((t) => t.id > s.sync.testId).sort((a, b) => at(a) - at(b) || a.id - b.id);
  for (const t of fresh) s.sync.testId = Math.max(s.sync.testId, t.id);
  for (const t of fresh) {
    const measured = at(t);
    const applied = (s.sync.testAt ??= {});
    if (measured < (applied[t.parameter] ?? 0) || now - measured > TEST_TRUTH_MS) continue;
    applied[t.parameter] = measured;
    if (t.parameter === "KH") s.kh = t.value;
    else if (t.parameter === "NO3") s.no3 = t.value;
    else if (t.parameter === "NH4") s.nh4 = t.value;
    else if (t.parameter === "pH") s.co2 = Math.max(0.1, 3 * s.kh * Math.pow(10, 7 - t.value));
  }
  for (const c of calibrations) {
    if (s.sync.calibrations[c.probe] === c.calibrated_at) continue;
    s.sync.calibrations[c.probe] = c.calibrated_at;
    const key = DRIFT_KEY[c.probe];
    if (key) s.drift[key] = 0;
  }
}

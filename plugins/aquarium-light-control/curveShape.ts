// The ONE definition of how a day's power cells become a continuous
// curve over time (AGENTS_TO_DO.md 2026-10-05 - "графік і реальна
// потужність суттєво відрізняються"). Shared by the server and the UI
// (same import-from-plugin-root convention as `testPlayback.ts`):
// - dmctw.ts samples it per minute for the real AUTO/Test output,
// - mpt.ts and the tabs' own Wh totals integrate it (`cellEnergyHours`),
// - AquariumProfileChart.jsx and both table previews draw it.
// Before this module the charts drew a quadratic B-spline through cell
// centers while the process ramped linearly from cell starts, and every
// Wh total was a plain cell sum - three different curves for one day.
//
// Cell model (the Day Curves editor's own): a cell covers
// `[unit, unit + cellUnits)` and holds one power value.
// - raw: a step function, each cell's value across its own span;
// - smooth: the curve the charts have always drawn - a quadratic
//   B-spline whose control points are the cell centers, wrapped
//   cyclically across midnight. A zero cell anchors at its own start
//   AND end instead of its center, so a 0W stretch is a true gap and a
//   ramp into it does not leak past the zero-crossing. The curve stays
//   inside the convex hull of its control values - it never exceeds its
//   largest cell, so per-channel ceiling checks on cell values alone
//   stay valid. Its area is NOT always the plain cell sum (a cell next
//   to a 0W stretch loses part of its area to the ramp), which is why
//   energy is integrated from this same curve, never summed from cells.
//
// The curve is linear in the cell values for a fixed geometry (which
// cells are zero), so it is built once as weights over cells: a value
// at any moment, a drawn segment, or a Wh total is the same weighted sum
// of whichever series (total, plant, one channel) the caller applies it
// to. Callers sampling several series of the same cells pass the
// TOTAL's own zero flags as geometry, so the series stay additive: sum
// of the channel curves == the total curve.

export type CalcMethod = "raw" | "smooth";

export const MINUTES_PER_DAY = 1440;

export interface CurvePoint {
  minute: number;
  powerWatts: number;
}

// Reads any point set as a step function (each point's value holds until
// the next one's minute, wrapping past midnight - the last value holds
// up to the first point) and samples it onto the full even grid for
// `stepMinutes` (`1440 / stepMinutes` cells). Used by the Day Curves
// editor when the step changes and when loading a legacy sparse curve,
// and by every consumer before building cells, so the cell model always
// gets one cell per step.
export function resampleToGrid(points: CurvePoint[], stepMinutes: number): CurvePoint[] {
  const sorted = [...points].sort((a, b) => a.minute - b.minute);
  const count = MINUTES_PER_DAY / stepMinutes;
  return Array.from({ length: count }, (_, i) => {
    const minute = i * stepMinutes;
    let value = sorted[sorted.length - 1]?.powerWatts ?? 0;
    for (const p of sorted) {
      if (p.minute <= minute) value = p.powerWatts;
      else break;
    }
    return { minute, powerWatts: value };
  });
}

// [cell index, weight] pairs - a value is `sum(weight * values[cell])`.
type Combo = [number, number][];

interface GeometrySegment {
  x0: number;
  cx: number;
  x1: number;
  p0: Combo;
  c: Combo;
  p1: Combo;
  visible: boolean;
}

export interface CurveShape {
  calcMethod: CalcMethod;
  cellUnits: number;
  units: number[];
  segments: GeometrySegment[];
}

// A drawable quadratic bezier from (x0,y0) through control (cx,cy) to
// (x1,y1), in value space (units, Watts). `visible` is false for a
// segment lying entirely on a 0W stretch - no line there (the fill still
// runs along the baseline). A ramp into or out of 0W stays visible, so
// the line follows the fill exactly.
export interface ShapeSegment {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  visible: boolean;
}

interface Anchor {
  unit: number;
  cell: number; // -1 for a zero anchor (always 0W)
  zero: boolean;
}

const mix = (a: Combo, wa: number, b: Combo, wb: number): Combo => [
  ...a.map(([k, w]): [number, number] => [k, w * wa]),
  ...b.map(([k, w]): [number, number] => [k, w * wb]),
];
const anchorCombo = (a: Anchor): Combo => (a.cell < 0 ? [] : [[a.cell, 1]]);

// `units` - each cell's start (ascending); `zeroCells` - geometry flags.
export function buildCurveShape(
  units: number[],
  zeroCells: boolean[],
  cellUnits: number,
  totalUnits: number,
  calcMethod: CalcMethod,
): CurveShape {
  if (calcMethod === "raw" || units.length === 0) return { calcMethod, cellUnits, units, segments: [] };
  const dayAnchors: Anchor[] = units.flatMap((unit, k) =>
    zeroCells[k]
      ? [
          { unit, cell: -1, zero: true },
          { unit: unit + cellUnits, cell: -1, zero: true },
        ]
      : [{ unit: unit + cellUnits / 2, cell: k, zero: false }],
  );
  const first = dayAnchors[0];
  const last = dayAnchors[dayAnchors.length - 1];
  const wrapped = [{ ...last, unit: last.unit - totalUnits }, ...dayAnchors, { ...first, unit: first.unit + totalUnits }];
  // Back-to-back zero cells share a boundary anchor - collapse the
  // duplicates (also avoids zero-length curve commands, a Chrome
  // rasterizer quirk that once dropped slivers of fill).
  const anchors = wrapped.filter((a, i) => i === 0 || !(a.unit === wrapped[i - 1].unit && a.zero && wrapped[i - 1].zero));

  const segments: GeometrySegment[] = [];
  let x0 = anchors[0].unit;
  let p0 = anchorCombo(anchors[0]);
  for (let i = 1; i < anchors.length; i++) {
    const c = anchors[i - 1];
    const n = anchors[i];
    const x1 = (c.unit + n.unit) / 2;
    const p1 = mix(anchorCombo(c), 0.5, anchorCombo(n), 0.5);
    const cCombo = anchorCombo(c);
    segments.push({ x0, cx: c.unit, x1, p0, c: cCombo, p1, visible: p0.length + cCombo.length + p1.length > 0 });
    x0 = x1;
    p0 = p1;
  }
  // Closing straight piece to the last anchor (control on the chord).
  const lastAnchor = anchors[anchors.length - 1];
  const lastCombo = anchorCombo(lastAnchor);
  segments.push({
    x0,
    cx: (x0 + lastAnchor.unit) / 2,
    x1: lastAnchor.unit,
    p0,
    c: mix(p0, 0.5, lastCombo, 0.5),
    p1: lastCombo,
    visible: p0.length + lastCombo.length > 0,
  });
  return { calcMethod, cellUnits, units, segments };
}

// Bezier parameter t for a given x - x(t) is monotonic on every segment
// (the control's x always lies between the end points' x).
function solveT(s: GeometrySegment, x: number): number {
  const a = s.x0 - 2 * s.cx + s.x1;
  const b = 2 * (s.cx - s.x0);
  const c = s.x0 - x;
  let t: number;
  if (Math.abs(a) < 1e-9) {
    t = b === 0 ? 0 : -c / b;
  } else {
    const root = Math.sqrt(Math.max(b * b - 4 * a * c, 0));
    t = (-b + root) / (2 * a);
    if (t < -1e-9 || t > 1 + 1e-9) t = (-b - root) / (2 * a);
  }
  return Math.min(Math.max(t, 0), 1);
}

// Cell weights of the curve at `unit`.
export function shapeWeightsAt(shape: CurveShape, unit: number): Combo {
  const { units } = shape;
  if (units.length === 0) return [];
  if (shape.calcMethod === "raw") {
    // Last cell starting at or before `unit` (the first one before it).
    let lo = 0;
    let hi = units.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (units[mid] <= unit) lo = mid;
      else hi = mid - 1;
    }
    return [[lo, 1]];
  }
  const segs = shape.segments;
  if (unit <= segs[0].x0) return segs[0].p0;
  if (unit >= segs[segs.length - 1].x1) return segs[segs.length - 1].p1;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid].x1 < unit) lo = mid + 1;
    else hi = mid;
  }
  const s = segs[lo];
  const t = solveT(s, unit);
  const u = 1 - t;
  return [...mix(s.p0, u * u, s.c, 2 * t * u), ...mix(s.p1, t * t, [], 0)];
}

const applyCombo = (combo: Combo, values: number[]) => combo.reduce((sum, [k, w]) => sum + w * (values[k] ?? 0), 0);

export function shapeValueAt(shape: CurveShape, values: number[], unit: number): number {
  return applyCombo(shapeWeightsAt(shape, unit), values);
}

// Hours each cell contributes to the day's Wh - `Wh = sum(watts[k] *
// hours[k])` for any series of these cells. Integrated per minute at
// the minute's middle, exactly how dmctw.ts samples the real output, so
// a Wh shown anywhere equals what the channels actually draw. Raw cells
// get their own plain duration.
export function cellEnergyHours(shape: CurveShape): number[] {
  const hours = new Array(shape.units.length).fill(0);
  if (shape.units.length === 0) return hours;
  if (shape.calcMethod === "raw") return hours.map(() => shape.cellUnits / 60);
  for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
    for (const [k, w] of shapeWeightsAt(shape, minute + 0.5)) hours[k] += w / 60;
  }
  return hours;
}

// Drawable segments of one series (smooth only - raw is drawn as a
// staircase straight from the cells).
export function shapeSegmentsFor(shape: CurveShape, values: number[]): ShapeSegment[] {
  return shape.segments.map((s) => ({
    x0: s.x0,
    y0: applyCombo(s.p0, values),
    cx: s.cx,
    cy: applyCombo(s.c, values),
    x1: s.x1,
    y1: applyCombo(s.p1, values),
    visible: s.visible,
  }));
}

// Convenience for a curve's own points (a bare Day Curve, where the
// total is the only series): geometry from the points themselves.
export function curveShapeOfPoints(points: CurvePoint[], stepMinutes: number, calcMethod: CalcMethod): CurveShape {
  const grid = resampleToGrid(points, stepMinutes);
  return buildCurveShape(
    grid.map((p) => p.minute),
    grid.map((p) => p.powerWatts === 0),
    stepMinutes,
    MINUTES_PER_DAY,
    calcMethod,
  );
}

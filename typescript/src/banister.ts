/**
 * Banister fitness-fatigue (impulse-response) model — TS port of soma
 * training_engine/banister.py. Verified against scipy in Phase-0 ST3.
 *
 * p(t) = p0 + k1·Σ load·e^(-(t-i)/tau1) - k2·Σ load·e^(-(t-i)/tau2)
 * Fit: tau1 and tau2 are searched, and p0, k1 and k2 are solved directly for each pair, because the
 * prediction is linear in them.
 */
export interface BanisterParams {
  p0: number; k1: number; k2: number; tau1: number; tau2: number;
}
export const DEFAULT_PARAMS: BanisterParams = { p0: 45.0, k1: 0.05, k2: 0.08, tau1: 42, tau2: 7 };

export type DailyLoad = [dayIndex: number, load: number];
export interface Anchor { day_index: number; vdot: number; }

/** Predict performance (VDOT) at a target day. */
export function banisterPredict(p: BanisterParams, dailyLoads: DailyLoad[], targetDay: number): number {
  let fit = 0, fat = 0;
  for (const [di, load] of dailyLoads) {
    const dt = targetDay - di;
    if (dt <= 0) continue;
    fit += load * Math.exp(-dt / p.tau1);
    fat += load * Math.exp(-dt / p.tau2);
  }
  return p.p0 + p.k1 * fit - p.k2 * fat;
}

/**
 * The decayed load on each of `targetDays` for one time constant, as banisterPredict sums it, but in one
 * pass over the days for all of them. The load carried from one day to the next only has to be multiplied
 * by e^(-gap/tau), so the passed days are never added up again.
 *
 * Days without load are left out and the gaps between the others kept, so a call of the returned function
 * costs one multiplication for each day with load and one exponential for each different gap length.
 */
export function decayedLoads(dailyLoads: DailyLoad[], targetDays: number[]): (tau: number) => Float64Array {
  const reads = targetDays.map((day, target) => ({ day, load: 0, target }));
  const loads = dailyLoads.filter(([, load]) => load !== 0).map(([day, load]) => ({ day, load, target: -1 }));
  // On the same day the read comes first: a day's own load does not count on that day.
  const events = [...reads, ...loads].sort((a, b) => a.day - b.day || b.target - a.target);
  const gaps: number[] = [];
  const gapIndex = new Map<number, number>();
  const n = events.length;
  const gapOf = new Int32Array(n), targetOf = new Int32Array(n), loadOf = new Float64Array(n);
  events.forEach((e, i) => {
    const gap = i === 0 ? 0 : e.day - events[i - 1].day;
    if (!gapIndex.has(gap)) { gapIndex.set(gap, gaps.length); gaps.push(gap); }
    gapOf[i] = gapIndex.get(gap)!;
    targetOf[i] = e.target;
    loadOf[i] = e.load;
  });
  return (tau) => {
    const decay = gaps.map((gap) => Math.exp(-gap / tau));
    const out = new Float64Array(targetDays.length);
    let carried = 0;
    for (let i = 0; i < n; i++) {
      carried *= decay[gapOf[i]];
      if (targetOf[i] >= 0) out[targetOf[i]] = carried;
      else carried += loadOf[i];
    }
    return out;
  };
}

/** The range of each setting. tau1 starts well above the end of tau2, so the two never change places. */
const RANGES: Record<keyof BanisterParams, readonly [number, number]> = {
  p0: [30, 55], k1: [0.001, 5], k2: [0.001, 10], tau1: [30, 80], tau2: [3, 15],
};

type Vec3 = [number, number, number];

/** Solves the symmetric system for the `free` settings, or null when the anchors do not determine them. */
function solveFree(ata: readonly Vec3[], atb: Vec3, held: Vec3, free: number[]): number[] | null {
  const n = free.length;
  const rows = free.map((a) => [
    ...free.map((b) => ata[a][b]),
    atb[a] - [0, 1, 2].reduce((sum, j) => (free.includes(j) ? sum : sum + ata[a][j] * held[j]), 0),
  ]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    // The columns have length one, so a small pivot means that two of them say the same.
    if (Math.abs(rows[pivot][col]) < 1e-10) return null;
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = rows[r][col] / rows[col][col];
      for (let c = col; c <= n; c++) rows[r][c] -= f * rows[col][c];
    }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

/**
 * The best p0, k1 and k2 inside their ranges for given decayed loads. The prediction is linear in the
 * three, so this is a least-squares problem with a direct answer. A setting is either free or held at
 * an end of its range, so the 27 combinations are solved and the best allowed one is taken.
 */
function solveLinear(fit: Float64Array, fat: Float64Array, vdots: number[], weights: number[]): { wsse: number; x: Vec3 } {
  const columns = [(_: number) => 1, (i: number) => fit[i], (i: number) => -fat[i]];
  // Columns of length one, because the sums of load are thousands of times larger than the 1 of p0.
  const size = columns.map((c) => Math.sqrt(vdots.reduce((s, _, i) => s + weights[i] * c(i) ** 2, 0)) || 1) as Vec3;
  const ata = columns.map((a, p) => columns.map((b, q) =>
    vdots.reduce((s, _, i) => s + weights[i] * a(i) * b(i), 0) / (size[p] * size[q])) as Vec3);
  const atb = columns.map((a, p) => vdots.reduce((s, y, i) => s + weights[i] * a(i) * y, 0) / size[p]) as Vec3;
  const ranges = [RANGES.p0, RANGES.k1, RANGES.k2];

  let best: { wsse: number; x: Vec3 } | null = null;
  for (let combo = 0; combo < 27; combo++) {
    const state = [combo % 3, Math.floor(combo / 3) % 3, Math.floor(combo / 9)]; // 0 free, 1 low end, 2 high end
    const held = state.map((s, j) => (s ? ranges[j][s - 1] * size[j] : 0)) as Vec3;
    const free = [0, 1, 2].filter((j) => state[j] === 0);
    const solved = solveFree(ata, atb, held, free);
    if (!solved) continue;
    const x = held.map((h, j) => (state[j] ? ranges[j][state[j] - 1] : solved[free.indexOf(j)] / size[j])) as Vec3;
    if (x.some((v, j) => !(v >= ranges[j][0] && v <= ranges[j][1]))) continue;
    const wsse = vdots.reduce((s, y, i) => s + weights[i] * (x[0] + x[1] * fit[i] - x[2] * fat[i] - y) ** 2, 0);
    if (!best || wsse < best.wsse) best = { wsse, x };
  }
  return best!; // never null: with all three held there is nothing to solve and nothing out of range
}

/**
 * Fit the model to anchor VDOTs. A recent anchor counts more, by half for each `recencyHalflifeDays`.
 *
 * Only tau1 and tau2 are searched, over their whole ranges and then in smaller and smaller steps around
 * the best places, and for each pair the other three settings are solved directly. The same input always
 * gives the same answer, and every setting stays inside its range.
 *
 * Few anchors can be explained equally well by many settings. Such a tie goes to the tau1 and tau2
 * nearest to those of DEFAULT_PARAMS.
 */
export function fitBanister(
  dailyLoads: DailyLoad[],
  anchors: Anchor[],
  opts: {
    /** @deprecated The fit no longer runs in generations, so this has no effect. */
    maxIterations?: number;
    recencyHalflifeDays?: number;
  } = {},
): BanisterParams {
  if (anchors.length < 2) return { ...DEFAULT_PARAMS };
  const halflife = opts.recencyHalflifeDays ?? 365;
  const maxDay = Math.max(...anchors.map((a) => a.day_index));
  const weights = anchors.map((a) => Math.exp((-Math.LN2 * (maxDay - a.day_index)) / halflife));
  const vdots = anchors.map((a) => a.vdot);

  const decayed = decayedLoads(dailyLoads, anchors.map((a) => a.day_index));
  const passes = new Map<number, Float64Array>();
  const at = (tau: number): Float64Array => {
    let sums = passes.get(tau);
    if (!sums) passes.set(tau, (sums = decayed(tau)));
    return sums;
  };

  interface Candidate { score: number; x: Vec3; tau1: number; tau2: number }
  // The distance from the default time constants only decides between fits that are equally good.
  const tie = 1e-13 * weights.reduce((s, w, i) => s + w * vdots[i] ** 2, 0);
  const fromDefault = (tau1: number, tau2: number) =>
    Math.abs(tau1 / DEFAULT_PARAMS.tau1 - 1) + Math.abs(tau2 / DEFAULT_PARAMS.tau2 - 1);
  const evaluate = (tau1: number, tau2: number): Candidate => {
    const { wsse, x } = solveLinear(at(tau1), at(tau2), vdots, weights);
    return { score: wsse + tie * fromDefault(tau1, tau2), x, tau1, tau2 };
  };

  const grid: Candidate[] = [];
  for (let tau1 = RANGES.tau1[0]; tau1 <= RANGES.tau1[1]; tau1++)
    for (let tau2 = RANGES.tau2[0]; tau2 <= RANGES.tau2[1]; tau2 += 0.5) grid.push(evaluate(tau1, tau2));
  const clip = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

  const starts = grid.sort((a, b) => a.score - b.score).slice(0, 5);
  let best = starts[0];
  for (const start of starts) {
    let here = start;
    for (let step1 = 0.5, step2 = 0.25; step1 > 1e-4;) {
      let next = here;
      for (const d1 of [-step1, 0, step1])
        for (const d2 of [-step2, 0, step2]) {
          const c = evaluate(clip(here.tau1 + d1, RANGES.tau1), clip(here.tau2 + d2, RANGES.tau2));
          if (c.score < next.score) next = c;
        }
      if (next === here) { step1 /= 2; step2 /= 2; } else here = next;
    }
    if (here.score < best.score) best = here;
  }
  return { p0: best.x[0], k1: best.x[1], k2: best.x[2], tau1: best.tau1, tau2: best.tau2 };
}

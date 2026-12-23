/**
 * Banister fitness-fatigue (impulse-response) model — TS port of soma
 * training_engine/banister.py. Verified against scipy in Phase-0 ST3.
 *
 * p(t) = p0 + k1·Σ load·e^(-(t-i)/tau1) - k2·Σ load·e^(-(t-i)/tau2)
 * Fit: differential evolution over 5 params + a Nelder-Mead polish
 * (matches scipy's differential_evolution + polish; naive DE undershoots).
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

// Deterministic PRNG (mulberry32, seed 42) so fits are reproducible like scipy(seed=42).
function makeRng(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fit Banister params to anchor VDOTs (recency-weighted). tau1 must exceed tau2+10. */
export function fitBanister(
  dailyLoads: DailyLoad[],
  anchors: Anchor[],
  opts: { maxIterations?: number; recencyHalflifeDays?: number } = {},
): BanisterParams {
  if (anchors.length < 2) return { ...DEFAULT_PARAMS };

  const gen = opts.maxIterations ?? 1000;
  const halflife = opts.recencyHalflifeDays ?? 365;
  const maxDay = Math.max(...anchors.map((a) => a.day_index));
  const ln2 = Math.log(2);
  const weights = anchors.map((a) => Math.exp((-ln2 * (maxDay - a.day_index)) / halflife));

  const bounds: Array<[number, number]> = [[30, 55], [0.001, 5], [0.001, 10], [30, 80], [3, 15]];
  const clip = (x: number[]) => x.map((v, j) => Math.min(bounds[j][1], Math.max(bounds[j][0], v)));
  // The fit asks for these sums tens of thousands of times, so they are read in one pass over the days.
  const decayed = decayedLoads(dailyLoads, anchors.map((a) => a.day_index));
  const obj = (x: number[]): number => {
    if (x[3] <= x[4] + 10) return 1e10; // tau1 > tau2 + 10 penalty
    const [p0, k1, k2, tau1, tau2] = x;
    const fit = decayed(tau1), fat = decayed(tau2);
    let wsse = 0;
    anchors.forEach((a, i) => { const d = p0 + k1 * fit[i] - k2 * fat[i] - a.vdot; wsse += weights[i] * d * d; });
    return wsse;
  };

  const rng = makeRng(42);
  const D = 5, NP = 15 * D, CR = 0.9;
  let pop = Array.from({ length: NP }, () => bounds.map(([lo, hi]) => lo + rng() * (hi - lo)));
  let fitv = pop.map(obj);
  let best = 0;
  for (let i = 1; i < NP; i++) if (fitv[i] < fitv[best]) best = i;
  for (let g = 0; g < gen; g++) {
    const F = 0.5 + rng() * 0.5; // dithered mutation (scipy default)
    for (let i = 0; i < NP; i++) {
      let a, b, c;
      do { a = Math.floor(rng() * NP); } while (a === i);
      do { b = Math.floor(rng() * NP); } while (b === i || b === a);
      do { c = Math.floor(rng() * NP); } while (c === i || c === a || c === b);
      const R = Math.floor(rng() * D);
      const trial = clip(pop[i].map((v, j) => (rng() < CR || j === R ? pop[best][j] + F * (pop[a][j] - pop[b][j]) : v)));
      const ft = obj(trial);
      if (ft < fitv[i]) { pop[i] = trial; fitv[i] = ft; if (ft < fitv[best]) best = i; }
    }
  }
  const polished = nelderMead(obj, pop[best], clip);
  return { p0: polished[0], k1: polished[1], k2: polished[2], tau1: polished[3], tau2: polished[4] };
}

/** Local polish (matches scipy's polish=True), so the fit reaches scipy-quality WSSE. */
function nelderMead(f: (x: number[]) => number, x0: number[], clip: (x: number[]) => number[]): number[] {
  const n = x0.length;
  let simplex = [x0.slice()];
  for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += p[i] !== 0 ? 0.05 * Math.abs(p[i]) : 0.01; simplex.push(p); }
  let fv = simplex.map(f);
  for (let it = 0; it < 2000; it++) {
    const ord = [...fv.keys()].sort((a, b) => fv[a] - fv[b]);
    simplex = ord.map((i) => simplex[i]); fv = ord.map((i) => fv[i]);
    const cen = x0.map((_, j) => simplex.slice(0, n).reduce((s, p) => s + p[j], 0) / n);
    const ref = clip(cen.map((c, j) => c + (c - simplex[n][j])));
    const fr = f(ref);
    if (fr < fv[0]) {
      const exp = clip(cen.map((c, j) => c + 2 * (c - simplex[n][j]))); const fe = f(exp);
      if (fe < fr) { simplex[n] = exp; fv[n] = fe; } else { simplex[n] = ref; fv[n] = fr; }
    } else if (fr < fv[n - 1]) { simplex[n] = ref; fv[n] = fr; }
    else {
      const con = clip(cen.map((c, j) => c + 0.5 * (simplex[n][j] - c))); const fc = f(con);
      if (fc < fv[n]) { simplex[n] = con; fv[n] = fc; }
      else { for (let i = 1; i <= n; i++) { simplex[i] = clip(simplex[i].map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j]))); fv[i] = f(simplex[i]); } }
    }
  }
  const bi = fv.indexOf(Math.min(...fv));
  return simplex[bi];
}

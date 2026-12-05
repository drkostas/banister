/**
 * Personal calibration — 4-phase readiness-weight progression. TS port of the
 * pure logic in soma training_engine/calibration.py.
 *
 * Phase 1 (<30d): equal weights (Dawes 1979 — unit weights beat regression at small n).
 * Phase 2 (>=30d): |Pearson r|-based weights.
 * Phase 3 (>=60d): LASSO (computed externally, passed in as lassoWeights).
 * Phase 4 (>=120d): Kalman placeholder — falls through to LASSO.
 *
 * compute_lasso_weights (sklearn) and advance_calibration (DB) live in the
 * consumer layer; this module owns the deterministic phase/correlation/selection logic.
 */

import { daysBetween } from "./dates";

export const SIGNAL_NAMES = ["hrv", "sleep", "rhr", "bb"] as const;
export type SignalName = (typeof SIGNAL_NAMES)[number];

export type Weights = Record<SignalName, number>;
export const EQUAL_WEIGHTS: Weights = { hrv: 0.25, sleep: 0.25, rhr: 0.25, bb: 0.25 };

const Z_TO_SIGNAL: Record<string, SignalName> = {
  hrv_z: "hrv",
  sleep_z: "sleep",
  rhr_z: "rhr",
  bb_z: "bb",
};

export interface CalibrationState {
  phase: number;
  dataDays: number;
  weights: Weights;
  correlations?: Record<SignalName, number> | null;
  forceEqual?: boolean;
}

/** Calibration phase from available data days (<30→1, >=30→2, >=60→3, >=120→4). */
export function getCurrentPhase(dataDays: number): number {
  if (dataDays >= 120) return 4;
  if (dataDays >= 60) return 3;
  if (dataDays >= 30) return 2;
  return 1;
}

/** Pearson correlation coefficient between two equal-length series. */
export function pearsonR(x: number[], y: number[]): number {
  const n = x.length;
  if (n === 0) return 0.0;
  const meanX = x.reduce((s, v) => s + v, 0) / n;
  const meanY = y.reduce((s, v) => s + v, 0) / n;
  let cov = 0, varX = 0, varY = 0;
  for (let i = 0; i < n; i++) {
    cov += (x[i] - meanX) * (y[i] - meanY);
    varX += (x[i] - meanX) ** 2;
    varY += (y[i] - meanY) ** 2;
  }
  const denom = Math.sqrt(varX * varY);
  return denom === 0.0 ? 0.0 : cov / denom;
}

/**
 * Within-individual Pearson r between each signal and session quality.
 * Keys of `signals` are z-score names (hrv_z, sleep_z, rhr_z, bb_z).
 * Requires >= 10 paired points per signal, else 0.0 for that signal.
 */
export function computeCorrelations(
  signals: Partial<Record<string, number[]>>,
  sessionQuality: number[],
): Record<SignalName, number> {
  const result = {} as Record<SignalName, number>;
  for (const [zKey, sigName] of Object.entries(Z_TO_SIGNAL)) {
    const values = signals[zKey] ?? [];
    const n = Math.min(values.length, sessionQuality.length);
    if (n < 10) { result[sigName] = 0.0; continue; }
    result[sigName] = pearsonR(values.slice(0, n), sessionQuality.slice(0, n));
  }
  return result;
}

/** Normalise |r| values to weights summing to 1.0 (all |r|<0.01 → equal weights). */
function absRWeights(correlations: Record<SignalName, number>): Weights {
  const absVals = {} as Weights;
  for (const k of SIGNAL_NAMES) absVals[k] = Math.abs(correlations[k] ?? 0);
  if (SIGNAL_NAMES.every((k) => absVals[k] < 0.01)) return { ...EQUAL_WEIGHTS };
  const total = SIGNAL_NAMES.reduce((s, k) => s + absVals[k], 0);
  const out = {} as Weights;
  for (const k of SIGNAL_NAMES) out[k] = absVals[k] / total;
  return out;
}

/**
 * Active weight set for a calibration phase.
 * force_equal → equal; P1 → equal; P2 → |r| (fallback equal); P3+ → LASSO
 * (fallback correlation, fallback equal).
 */
export function getActiveWeights(
  phase: number,
  correlations?: Record<SignalName, number> | null,
  lassoWeights?: Weights | null,
  forceEqual = false,
): Weights {
  if (forceEqual) return { ...EQUAL_WEIGHTS };
  if (phase <= 1) return { ...EQUAL_WEIGHTS };
  if (phase === 2) return correlations ? absRWeights(correlations) : { ...EQUAL_WEIGHTS };
  // Phase 3 and 4
  if (lassoWeights) return { ...lassoWeights };
  if (correlations) return absRWeights(correlations);
  return { ...EQUAL_WEIGHTS };
}

/** How many paired days the equal weights count as in `shrunkWeights`. */
export const SHRINK_PRIOR_DAYS = 50;

/**
 * Equal weights, moved toward the signals that went with better sessions only as far as the
 * evidence allows. Each signal counts 0.25 plus its positive correlation times
 * pairedDays / (pairedDays + priorDays), and the four are scaled to sum to one.
 *
 * With no paired days this is equal weights (Dawes 1979), and each new paired day moves it a little
 * further toward the correlations. A signal that went with worse sessions keeps the equal base
 * rather than losing weight below it or counting backwards, because the composite reads every
 * signal as "higher is better" and a weak negative link is not enough to reverse that.
 *
 * In a walk-forward test on one runner's 62 run days, where each day was scored with weights
 * learned only from the days before it, this ranked the held-out runs better than equal weights in
 * 80 to 94% of resamples and never more than 0.03 worse. Weighting by |r| alone did no better than
 * equal weights.
 */
export function shrunkWeights(
  correlations: Readonly<Record<SignalName, number>>,
  pairedDays: number,
  priorDays = SHRINK_PRIOR_DAYS,
): Weights {
  const n = Number.isFinite(pairedDays) && pairedDays > 0 ? pairedDays : 0;
  const prior = Number.isFinite(priorDays) && priorDays > 0 ? priorDays : SHRINK_PRIOR_DAYS;
  const pull = n / (n + prior);
  const raw = {} as Weights;
  for (const k of SIGNAL_NAMES) {
    const r = correlations[k];
    raw[k] = EQUAL_WEIGHTS[k] + (Number.isFinite(r) && r > 0 ? r * pull : 0);
  }
  const total = SIGNAL_NAMES.reduce((s, k) => s + raw[k], 0);
  const out = {} as Weights;
  for (const k of SIGNAL_NAMES) out[k] = raw[k] / total;
  return out;
}

// ---------------------------------------------------------------------------
// Session quality from running efficiency, and the calibration from it
// ---------------------------------------------------------------------------

/**
 * How a run went against the runner's own recent runs: its efficiency factor (speed per heartbeat,
 * `computeEfficiencyFactor`) over the median of the earlier runs' factors, minus one. 0.03 means 3%
 * more speed per heartbeat than usual, and -0.05 means 5% less. Null when the run's factor is not
 * positive or fewer than `minPrior` earlier runs have one, since a median of one or two runs says
 * little.
 */
export function relativeEfficiency(ef: number, priorEfs: readonly number[], minPrior = 3): number | null {
  if (!(ef > 0)) return null;
  const sorted = priorEfs.filter((x) => x > 0).sort((a, b) => a - b);
  if (sorted.length < Math.max(1, minPrior)) return null;
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return ef / median - 1;
}

/** One run day: its date (YYYY-MM-DD, or a timestamp whose date part is read) and its efficiency factor. */
export interface RunEfficiency {
  date: string;
  ef: number;
}

/**
 * The session quality of each run day: the run's `relativeEfficiency` against the runs of the
 * `windowDays` days before it, the day itself left out. Expects one run per date, and when two share
 * a date the first one listed is used. Days without a quality (too few earlier runs) are left out.
 */
export function sessionQualityByDate(
  runs: readonly RunEfficiency[],
  windowDays = 28,
  minPrior = 3,
): Record<string, number> {
  const byDate = new Map<string, number>();
  for (const run of runs) {
    const date = run.date.slice(0, 10);
    if (!byDate.has(date)) byDate.set(date, run.ef);
  }
  const days = [...byDate.entries()];
  const out: Record<string, number> = {};
  for (const [date, ef] of days) {
    const prior = days
      .filter(([d]) => {
        const back = daysBetween(d, date);
        return back >= 1 && back <= windowDays;
      })
      .map(([, e]) => e);
    const q = relativeEfficiency(ef, prior, minPrior);
    if (q !== null) out[date] = q;
  }
  return out;
}

/** One day's readiness z-scores, as `computeReadiness` takes them. */
export interface CalibrationDay {
  date: string;
  hrv_z: number | null;
  sleep_z: number | null;
  rhr_z: number | null;
  bb_z: number | null;
}

export interface CalibrationInput {
  /** Days of readiness data so far, which set the phase (`getCurrentPhase`). */
  dataDays: number;
  /** Each day's readiness z-scores. */
  readiness: readonly CalibrationDay[];
  /** Session quality by date, for example from `sessionQualityByDate`. */
  quality: Readonly<Record<string, number>>;
  /** Equal weights whatever the data says. */
  forceEqual?: boolean;
  /** LASSO weights computed by the caller, used from phase 3. */
  lassoWeights?: Weights | null;
  /** Keep equal weights until at least this many days pair a readiness reading with a quality. */
  minPairedDays?: number;
  /**
   * How the weights follow the correlations. "phase", the default, is `getActiveWeights`: equal
   * weights, then |r|, then LASSO, by phase. "shrunk" is `shrunkWeights` over the paired days,
   * whatever the phase. `forceEqual` and `minPairedDays` apply to both.
   */
  weighting?: "phase" | "shrunk";
  /** For "shrunk": how many paired days the equal weights count as (`SHRINK_PRIOR_DAYS`). */
  priorDays?: number;
}

export interface Calibration extends CalibrationState {
  correlations: Record<SignalName, number>;
  /** Days that had all four signals and a session quality, the days the correlations come from. */
  pairedDays: number;
}

/**
 * The personal calibration from readiness and session quality: pairs each day's four z-scores with
 * that day's quality, then runs `getCurrentPhase`, `computeCorrelations` and `getActiveWeights`.
 *
 * A day counts only when all four signals and a quality are known, because the correlations share
 * one quality series. The correlations keep their sign, so a caller can show which way each signal
 * went. `getActiveWeights` weights them by size, and `shrunkWeights` (weighting "shrunk") by their
 * positive part and the number of paired days.
 */
export function calibrate(input: CalibrationInput): Calibration {
  const phase = getCurrentPhase(input.dataDays);
  const signals: Record<string, number[]> = { hrv_z: [], sleep_z: [], rhr_z: [], bb_z: [] };
  const quality: number[] = [];
  const known = (z: number | null | undefined): z is number => z !== null && z !== undefined && Number.isFinite(z);
  for (const day of input.readiness) {
    const q = input.quality[day.date.slice(0, 10)];
    if (!known(q)) continue;
    if (!known(day.hrv_z) || !known(day.sleep_z) || !known(day.rhr_z) || !known(day.bb_z)) continue;
    signals.hrv_z.push(day.hrv_z);
    signals.sleep_z.push(day.sleep_z);
    signals.rhr_z.push(day.rhr_z);
    signals.bb_z.push(day.bb_z);
    quality.push(q);
  }
  const pairedDays = quality.length;
  const correlations = computeCorrelations(signals, quality);
  const forceEqual = input.forceEqual ?? false;
  const weights =
    forceEqual || pairedDays < (input.minPairedDays ?? 0)
      ? { ...EQUAL_WEIGHTS }
      : input.weighting === "shrunk"
        ? shrunkWeights(correlations, pairedDays, input.priorDays)
        : getActiveWeights(phase, correlations, input.lassoWeights ?? null, forceEqual);
  return { phase, dataDays: input.dataDays, weights, correlations, forceEqual, pairedDays };
}

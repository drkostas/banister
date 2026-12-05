/**
 * The daily load series a Banister projection reads, from the loads already done and the runs a
 * plan still has to come.
 *
 * Real loads are in the units of the activity load stream (EPOC-like, a few hundred for a hard
 * day). A plan only knows each run's distance and type, so its raw load is the distance times an
 * intensity for the type, which is about 0 to 15. `planLoadScale` brings the plan to the units of
 * the real loads by comparing their recent averages, and `buildDatedLoads` lays out one entry per
 * calendar day: the real load where there is one, the plan's scaled load where there is not.
 */
import { addDays } from "./dates";
import type { DatedLoad } from "./projection";

/** How hard each run type is per kilometre, relative to a tempo run. */
export const RUN_INTENSITY: Readonly<Record<string, number>> = Object.freeze({
  easy: 0.6,
  recovery: 0.5,
  tempo: 1.0,
  threshold: 1.0,
  intervals: 1.2,
  long: 0.8,
  race: 1.3,
  strides: 0.7,
  rest: 0,
});

/** The intensity of a run type that is not in `RUN_INTENSITY`. */
export const DEFAULT_RUN_INTENSITY = 0.6;

/** The intensity of a run type, or `DEFAULT_RUN_INTENSITY` for a type the table does not have. */
export function runIntensity(runType: string | null | undefined): number {
  const key = runType ?? "";
  return Object.prototype.hasOwnProperty.call(RUN_INTENSITY, key) ? RUN_INTENSITY[key] : DEFAULT_RUN_INTENSITY;
}

/** A run a plan has on a day. */
export interface PlannedRun {
  date: string; // YYYY-MM-DD
  runType: string | null | undefined;
  distanceKm: number | null | undefined;
}

/** A planned run's load in plan units: its distance times its intensity, 0 for no distance. */
export function rawPlanLoad(run: Pick<PlannedRun, "runType" | "distanceKm">): number {
  const km = Number(run.distanceKm);
  if (!Number.isFinite(km) || km <= 0) return 0;
  return km * runIntensity(run.runType);
}

/** How many recent real loads `planLoadScale` averages by default. */
export const SCALE_RECENT_LOADS = 30;

/**
 * The factor that brings plan loads to the units of the real loads: the mean of the last
 * `recentLoads` real loads above zero over the mean of the plan's raw loads above zero. It is 1
 * when either side has none, because there is then nothing to compare or nothing to scale.
 *
 * @param actualLoads Real daily loads in date order. Days at zero are skipped.
 */
export function planLoadScale(
  actualLoads: readonly number[],
  plan: readonly Pick<PlannedRun, "runType" | "distanceKm">[],
  recentLoads: number = SCALE_RECENT_LOADS,
): number {
  const recent = actualLoads.filter((v) => Number.isFinite(v) && v > 0).slice(-recentLoads);
  const raw = plan.map(rawPlanLoad).filter((v) => v > 0);
  if (recent.length === 0 || raw.length === 0) return 1;
  const mean = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / xs.length;
  return mean(recent) / mean(raw);
}

/** A projection forgets a load after about five of its longer time constant. */
export const LOOKBACK_TAUS = 5;

/** The days of history a projection needs before its first day: `LOOKBACK_TAUS` × the longer tau. */
export function seriesLookbackDays(params: { tau1: number; tau2: number }): number {
  return Math.ceil(LOOKBACK_TAUS * Math.max(params.tau1, params.tau2));
}

export interface DatedLoadsInput {
  /** Real loads by date, from the activity load stream. A load at zero or below counts as none. */
  actual: readonly DatedLoad[];
  /** The plan's runs. Each counts only on a day with no real load. */
  plan: readonly PlannedRun[];
  /** The first day the projection is read for. The series starts its lookback before. */
  from: string;
  /** The last day, included (for example the race day). */
  to: string;
  /** The time constants of the projection, for the lookback. */
  params: { tau1: number; tau2: number };
  /** The plan scale. By default `planLoadScale` over the real loads in date order and the plan. */
  scale?: number;
}

/**
 * One load per calendar day, from `seriesLookbackDays` before `from` to `to`: the real load when
 * there is one above zero, else the plan's raw load times the scale, else 0. The dates are stepped
 * as dates, so the series is the same on a machine in any time zone.
 */
export function buildDatedLoads(input: DatedLoadsInput): DatedLoad[] {
  const actual = new Map<string, number>();
  for (const l of [...input.actual].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    if (Number.isFinite(l.load) && l.load > 0) actual.set(l.date.slice(0, 10), l.load);
  }
  const scale = input.scale ?? planLoadScale([...actual.values()], input.plan);
  const planned = new Map<string, number>();
  for (const run of input.plan) {
    const raw = rawPlanLoad(run);
    if (raw > 0) planned.set(run.date.slice(0, 10), raw * scale);
  }

  const loads: DatedLoad[] = [];
  const to = input.to.slice(0, 10);
  for (let d = addDays(input.from, -seriesLookbackDays(input.params)); d <= to; d = addDays(d, 1)) {
    loads.push({ date: d, load: actual.get(d) ?? planned.get(d) ?? 0 });
  }
  return loads;
}

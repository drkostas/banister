/**
 * Readiness stream. Ported from the Python training engine soma once carried; this is the source now.
 * Daily readiness (traffic light) from biometric z-scores vs a 28-day baseline:
 * HRV, sleep time, RHR (inverted), morning body battery. Equal-weight composite
 * (Dawes 1979) unless personal weights are given, plus hard overrides.
 */
import type { SignalName, Weights } from "./calibration";

const r = (x: number, n: number) => Number(x.toFixed(n));

/** Population z-score of value vs baseline; 0.0 if <7 samples or zero std. */
export function zScore(value: number, baseline: number[]): number {
  if (baseline.length < 7) return 0.0;
  const n = baseline.length;
  const mean = baseline.reduce((a, b) => a + b, 0) / n;
  const variance = baseline.reduce((a, x) => a + (x - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  if (std === 0.0) return 0.0;
  return (value - mean) / std;
}

export interface ReadinessSignals {
  hrv_z: number | null;
  sleep_z: number | null;
  rhr_z: number | null;
  bb_z: number | null;
  /** Last night's sleep in hours; null when the night is missing (#647). */
  sleep_hours: number | null;
  body_battery_morning?: number | null;
}

/** "unknown" = last night is missing; never rendered as green. */
export type TrafficLight = "green" | "yellow" | "red" | "unknown";

export interface Readiness {
  hrv_z_score: number | null;
  sleep_z_score: number | null;
  rhr_z_score: number | null;
  body_battery_z_score: number | null;
  /** null when the light is unknown (no last-night inputs to score). */
  composite_score: number | null;
  traffic_light: TrafficLight;
  flags: string[];
}

/**
 * Weighted mean of the signals present. The weights of the signals present are scaled to sum to
 * one, so a signal missing today leaves the composite to the others. Without weights, or when the
 * signals present all have weight 0, it is their plain mean.
 */
function composite(present: readonly [SignalName, number][], weights?: Weights | null): number {
  if (!present.length) return 0.0;
  const plain = present.reduce((a, [, z]) => a + z, 0) / present.length;
  if (!weights) return plain;
  const total = present.reduce((a, [k]) => a + Math.max(0, weights[k] ?? 0), 0);
  if (!(total > 0)) return plain;
  return present.reduce((a, [k, z]) => a + Math.max(0, weights[k] ?? 0) * z, 0) / total;
}

/**
 * Traffic-light readiness from signal z-scores + hard overrides.
 *
 * `weights` sets how much each signal counts in the composite score, for example the personal
 * weights `calibrate` learns. Without them every signal counts the same (Dawes 1979). The traffic
 * light and its flags never depend on the weights.
 */
export function computeReadiness(signals: ReadinessSignals, weights?: Weights | null): Readiness {
  const { hrv_z, sleep_z, rhr_z, bb_z, sleep_hours } = signals;
  const bodyBatteryMorning = signals.body_battery_morning ?? null;

  const present = ([["hrv", hrv_z], ["sleep", sleep_z], ["rhr", rhr_z], ["bb", bb_z]] as [SignalName, number | null | undefined][])
    .filter((e): e is [SignalName, number] => e[1] !== null && e[1] !== undefined);
  const zValues = present.map(([, z]) => z);
  const compositeScore = composite(present, weights);

  const flags: string[] = [];
  // Last night is the anchor of a readiness call. Without it (watch not worn, sleep
  // not synced) the light is "unknown" — never green by default (#647). Hard safety
  // overrides below can still force RED from the inputs that do exist.
  const unknown = sleep_hours === null || sleep_hours === undefined;
  let trafficLight: TrafficLight = unknown ? "unknown" : "green";

  if (unknown) flags.push("no_sleep_data");
  else if (sleep_hours < 5.0) { flags.push("sleep_under_5h"); trafficLight = "red"; }
  if (bodyBatteryMorning !== null && bodyBatteryMorning < 25) { flags.push("body_battery_critical"); trafficLight = "red"; }
  if (hrv_z !== null && hrv_z !== undefined && hrv_z < -0.5) flags.push("hrv_below_swc");

  const flaggedCount = zValues.filter((z) => z < -1.0).length;
  if (flaggedCount >= 3) { flags.push("3_of_4_flagged"); trafficLight = "red"; }
  else if (flaggedCount >= 2 && trafficLight === "green") { flags.push("2_of_4_flagged"); trafficLight = "yellow"; }

  return {
    hrv_z_score: hrv_z,
    sleep_z_score: sleep_z,
    rhr_z_score: rhr_z,
    body_battery_z_score: bb_z,
    composite_score: trafficLight === "unknown" ? null : r(compositeScore, 4),
    traffic_light: trafficLight,
    flags,
  };
}

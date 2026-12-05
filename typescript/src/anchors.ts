/**
 * Maximal-effort anchor runs for the Banister fit.
 *
 * A run is an anchor when its average heart rate is at least a share of HRmax (90% by default) and it
 * covers at least a minimum distance (2 km by default). Each anchor carries the VDOT its distance and
 * time imply, and anchors come back in date order.
 */
import { vdotFromRace } from "./vdot";

export interface RunInput { date: string; avg_hr: number; distance_m: number; duration_s: number; activity_id?: number; }
export interface AnchorRun extends RunInput { vdot: number; }

export function detectAnchorRuns(
  runs: RunInput[], estimatedHrmax: number, hrThresholdPct = 0.9, minDistanceM = 2000,
): AnchorRun[] {
  const hrCutoff = estimatedHrmax * hrThresholdPct;
  const anchors: AnchorRun[] = [];
  for (const run of runs) {
    const avgHr = run.avg_hr || 0, distanceM = run.distance_m || 0, durationS = run.duration_s || 0;
    if (avgHr < hrCutoff || distanceM < minDistanceM || durationS <= 0) continue;
    anchors.push({ ...run, vdot: vdotFromRace(distanceM, durationS) });
  }
  anchors.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return anchors;
}

/** A race result: the day, the race's distance in metres and the finishing time in seconds. */
export interface RaceResultInput {
  date: string;
  distance_m: number;
  duration_s: number;
}

/** A race used as an anchor, with the VDOT its distance and time imply. */
export interface RaceAnchor extends RaceResultInput {
  vdot: number;
  race: true;
}

/**
 * Race results added to the detected anchor runs. A race is a maximal effort by definition, and its
 * distance is the course's rather than a GPS track's, so on a day with a race the race takes the
 * place of the runs detected that day (the same effort, measured less well). Days are compared on
 * their first ten characters, so a timestamp matches its date. The result is in date order, as
 * detectAnchorRuns gives it.
 */
export function mergeRaceAnchors(detected: AnchorRun[], races: RaceResultInput[]): (AnchorRun | RaceAnchor)[] {
  if (!races.length) return detected;
  const raceDays = new Set(races.map((r) => r.date.slice(0, 10)));
  const raceAnchors: RaceAnchor[] = races.map((r) => ({ ...r, vdot: vdotFromRace(r.distance_m, r.duration_s), race: true }));
  const merged: (AnchorRun | RaceAnchor)[] = [...detected.filter((a) => !raceDays.has(a.date.slice(0, 10))), ...raceAnchors];
  return merged.sort((a, b) => (a.date.slice(0, 10) < b.date.slice(0, 10) ? -1 : a.date.slice(0, 10) > b.date.slice(0, 10) ? 1 : 0));
}

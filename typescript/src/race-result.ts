/**
 * A race result as a person types it, checked before it becomes an anchor of the fit.
 *
 * Every race result is a maximal effort the Banister fit is anchored to (mergeRaceAnchors), and the
 * fit sets every pace, prediction and projection made from it. A slipped digit, such as a marathon
 * time typed for a 10K, would pull all of them, so a typed result is refused here unless its date,
 * distance and time give a VDOT a real race can give. A web form and a phone form of the same app
 * then share one rule and one set of messages.
 */
import { RACE_DISTANCES, vdotFromRace } from "./vdot";
import { parseTimeStr } from "./format";

/** The lowest VDOT a race result may give. The Daniels tables run from 30 to 85. */
export const RACE_VDOT_MIN = 20;
/** The highest VDOT a race result may give. */
export const RACE_VDOT_MAX = 90;

/** The shortest race distance accepted, in metres. */
export const RACE_DISTANCE_MIN_M = 1500;
/** The longest race distance accepted, in metres. */
export const RACE_DISTANCE_MAX_M = 100_000;

/** The longest name kept. A longer one is cut. */
export const RACE_NAME_MAX = 80;

/** A race result as a form sends it. Every field is checked, so any value may arrive. */
export interface TypedRaceResult {
  /** The race day, YYYY-MM-DD. */
  date?: unknown;
  /** The key of one of RACE_DISTANCES ("5k", "10k", "half", "marathon"), or absent with `distanceKm`. */
  distance?: unknown;
  /** Any other distance, in kilometres, as a number or as typed. */
  distanceKm?: unknown;
  /** The finishing time as typed, "M:SS" or "H:MM:SS" (parseTimeStr). */
  time?: unknown;
  /** An optional name, such as the race's. */
  name?: unknown;
}

/** A race result that passed checkRaceResult. */
export interface CheckedRaceResult {
  raceDate: string;
  distanceM: number;
  timeSeconds: number;
  /** The trimmed name, or null when none was given. */
  name: string | null;
  /** The VDOT the distance and time imply (vdotFromRace). */
  vdot: number;
}

export type RaceResultCheck = { ok: true; value: CheckedRaceResult } | { ok: false; error: string };

function isCalendarDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * The distance a form gives, in metres: the preset's length for a key of RACE_DISTANCES, otherwise
 * `distanceKm` in metres, to a tenth of a metre. Null when neither gives a number.
 */
export function raceDistanceMeters(input: Pick<TypedRaceResult, "distance" | "distanceKm">): number | null {
  const preset = RACE_DISTANCES.find((d) => d.key === input.distance);
  if (preset) return preset.meters;
  if (input.distanceKm == null || input.distanceKm === "") return null;
  const km = typeof input.distanceKm === "number" ? input.distanceKm : Number(input.distanceKm);
  if (!Number.isFinite(km)) return null;
  return Math.round(km * 1000 * 10) / 10;
}

/** True when a VDOT is one a real race can give, between RACE_VDOT_MIN and RACE_VDOT_MAX. */
export function plausibleRaceVdot(vdot: number): boolean {
  return Number.isFinite(vdot) && vdot >= RACE_VDOT_MIN && vdot <= RACE_VDOT_MAX;
}

/**
 * Accept a race result, or say what is wrong with it in a sentence a form can show. `today` is the
 * runner's own calendar date, YYYY-MM-DD, so a race can be entered on its evening and never ahead.
 */
export function checkRaceResult(input: TypedRaceResult, today: string): RaceResultCheck {
  const date = typeof input.date === "string" ? input.date.trim() : "";
  if (!isCalendarDate(date)) return { ok: false, error: "Give the race day as a date." };
  if (date > today) return { ok: false, error: "The race day is in the future." };
  if (date < "2000-01-01") return { ok: false, error: "The race day is before 2000." };

  const distanceM = raceDistanceMeters(input);
  if (distanceM == null) return { ok: false, error: "Choose a distance, or give it in kilometres." };
  if (distanceM < RACE_DISTANCE_MIN_M || distanceM > RACE_DISTANCE_MAX_M) {
    return {
      ok: false,
      error: `The distance must be between ${RACE_DISTANCE_MIN_M / 1000} and ${RACE_DISTANCE_MAX_M / 1000} km.`,
    };
  }

  const timeSeconds = typeof input.time === "string" ? parseTimeStr(input.time) : null;
  if (timeSeconds == null || timeSeconds <= 0) {
    return { ok: false, error: "Give the time as minutes and seconds (43:27) or hours, minutes and seconds (1:43:27)." };
  }

  const vdot = vdotFromRace(distanceM, timeSeconds);
  if (!plausibleRaceVdot(vdot)) {
    const shown = Number.isFinite(vdot) ? vdot.toFixed(1) : "no number";
    return {
      ok: false,
      error: `That time at that distance gives a VDOT of ${shown}, outside ${RACE_VDOT_MIN} to ${RACE_VDOT_MAX}. Check the distance and the time.`,
    };
  }

  const rawName = typeof input.name === "string" ? input.name.trim() : "";
  const name = rawName ? rawName.slice(0, RACE_NAME_MAX) : null;

  return { ok: true, value: { raceDate: date, distanceM, timeSeconds, name, vdot } };
}

/** The VDOT a typed distance and time imply, and whether a real race can give it. */
export interface RaceVdotPreview {
  vdot: number;
  plausible: boolean;
}

/**
 * The VDOT a form's distance and time imply, to show before the result is saved, or null while
 * the time cannot be read or the distance is missing. The date is not needed and not read.
 */
export function raceVdotPreview(input: Pick<TypedRaceResult, "distance" | "distanceKm" | "time">): RaceVdotPreview | null {
  const seconds = typeof input.time === "string" ? parseTimeStr(input.time) : null;
  const meters = raceDistanceMeters(input);
  if (!seconds || seconds <= 0 || meters == null || meters <= 0) return null;
  const vdot = vdotFromRace(meters, seconds);
  if (!Number.isFinite(vdot)) return null;
  return { vdot, plausible: plausibleRaceVdot(vdot) };
}

/**
 * The label of a distance: the label of RACE_DISTANCES when it is one of them (to half a metre),
 * otherwise kilometres with at most two decimals ("15 km", "8.05 km").
 */
export function raceDistanceLabel(distanceM: number): string {
  const preset = RACE_DISTANCES.find((d) => Math.abs(d.meters - distanceM) < 0.5);
  if (preset) return preset.label;
  const km = distanceM / 1000;
  return `${Number.isInteger(km) ? km : km.toFixed(2).replace(/\.?0+$/, "")} km`;
}

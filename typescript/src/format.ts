/**
 * Display formatters for paces and durations. Pure string helpers, shared so
 * the web and the app print the same "M:SS" for the same seconds.
 */

/** Seconds per km to "M:SS". Rounds the total first so ":60" can never render. */
export function paceStr(secPerKm: number): string {
  const t = Math.round(secPerKm);
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Total seconds to "H:MM:SS", or "M:SS" under an hour. */
export function timeStr(totalSec: number): string {
  const t = Math.round(totalSec);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

/** How a duration is brought to the whole minute: to the nearest one, or down, as a running clock does. */
export type DurationRounding = "nearest" | "down";

/**
 * Whole hours and the minutes left over in a duration of `totalSec` seconds. The total is
 * brought to the minute before it is split, so the minutes are always 0 to 59 and 1:59:42
 * is two hours, never one hour and sixty minutes.
 */
export function durationParts(totalSec: number, round: DurationRounding = "nearest"): { h: number; m: number } {
  const t = round === "down" ? Math.floor(totalSec / 60) : Math.round(totalSec / 60);
  return { h: Math.floor(t / 60), m: t % 60 };
}

export interface DurationStrOptions {
  /** To the nearest minute (the default), or down. */
  round?: DurationRounding;
  /** Print the hours even when there are none ("0h 45m"), so a column of durations lines up. */
  alwaysHours?: boolean;
}

/** Total seconds to "1h 23m", or "23m" under an hour. */
export function durationStr(totalSec: number, opts: DurationStrOptions = {}): string {
  const { h, m } = durationParts(totalSec, opts.round);
  return h > 0 || opts.alwaysHours ? `${h}h ${m}m` : `${m}m`;
}

/**
 * A typed time as seconds: "M:SS" or "H:MM:SS", the forms timeStr prints, so it reads back what
 * timeStr wrote. The first part may run past 59 ("103:27"), the others are two digits from 00 to
 * 59, and the seconds may carry a fraction ("19:57.4"). Spaces around it are ignored. Anything
 * else gives null.
 */
export function parseTimeStr(text: string): number | null {
  const m = /^(\d+)(?::([0-5]\d))?:([0-5]\d(?:\.\d+)?)$/.exec(text.trim());
  if (!m) return null;
  const [, first, middle, last] = m;
  const seconds = Number(last);
  return middle === undefined
    ? Number(first) * 60 + seconds
    : Number(first) * 3600 + Number(middle) * 60 + seconds;
}

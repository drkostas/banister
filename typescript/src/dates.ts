/**
 * Whole days between two YYYY-MM-DD dates (b minus a).
 *
 * Counted between UTC midnights, so the answer depends only on the two dates and never on the time
 * zone of the machine running it (local midnights are a day apart in hours that vary across a
 * daylight-saving change, or across a zone's change of offset).
 */
export function daysBetween(a: string, b: string): number {
  const msA = Date.parse(a.slice(0, 10) + "T00:00:00Z");
  const msB = Date.parse(b.slice(0, 10) + "T00:00:00Z");
  return Math.round((msB - msA) / 86_400_000);
}

/**
 * The YYYY-MM-DD date n days after d (before it when n is negative).
 *
 * Stepped between UTC midnights, like daysBetween, so the answer never depends on the time zone of
 * the machine running it. Stepping a local midnight and reading its UTC date gives the day before
 * in any zone ahead of UTC.
 */
export function addDays(d: string, n: number): string {
  return new Date(Date.parse(d.slice(0, 10) + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
}

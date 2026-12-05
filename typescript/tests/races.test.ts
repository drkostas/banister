import { describe, it, expect } from "vitest";
import { RACE_DISTANCES, racePredictions, timeFromVdot, vdotFromRace, hmSecondsFromVdot } from "../src/vdot";
import { mergeRaceAnchors, detectAnchorRuns } from "../src/anchors";
import { parseTimeStr, timeStr } from "../src/format";

describe("racePredictions", () => {
  it("gives 5K, 10K, the half marathon and the marathon, slowest last", () => {
    const p = racePredictions(50);
    expect(p.map((r) => r.key)).toEqual(["5k", "10k", "half", "marathon"]);
    for (let i = 1; i < p.length; i++) expect(p[i].seconds).toBeGreaterThan(p[i - 1].seconds);
  });

  it("matches Daniels' table at VDOT 50 to within a few seconds", () => {
    // Daniels' Running Formula, VDOT 50: 5K 19:57, 10K 41:21, half 1:31:35, marathon 3:10:49.
    const s = Object.fromEntries(racePredictions(50).map((r) => [r.key, r.seconds]));
    expect(Math.abs(s["5k"] - (19 * 60 + 57))).toBeLessThan(5);
    expect(Math.abs(s["10k"] - (41 * 60 + 21))).toBeLessThan(5);
    expect(Math.abs(s.half - (91 * 60 + 35))).toBeLessThan(5);
    expect(Math.abs(s.marathon - (190 * 60 + 49))).toBeLessThan(10);
  });

  it("is timeFromVdot at each distance, so each time gives back the VDOT", () => {
    for (const r of racePredictions(43.7)) {
      expect(r.seconds).toBe(timeFromVdot(43.7, r.meters));
      expect(vdotFromRace(r.meters, r.seconds)).toBeCloseTo(43.7, 6);
    }
    const half = racePredictions(43.7).find((r) => r.key === "half")!;
    expect(Math.round(half.seconds)).toBe(hmSecondsFromVdot(43.7));
  });

  it("takes other distances", () => {
    const p = racePredictions(45, [{ key: "mile", label: "Mile", meters: 1609.344 }]);
    expect(p).toHaveLength(1);
    expect(p[0].seconds).toBe(timeFromVdot(45, 1609.344));
    expect(RACE_DISTANCES).toHaveLength(4);
  });
});

describe("parseTimeStr", () => {
  it("reads M:SS and H:MM:SS", () => {
    expect(parseTimeStr("19:57")).toBe(1197);
    expect(parseTimeStr("1:43:27")).toBe(6207);
    expect(parseTimeStr("0:59")).toBe(59);
    expect(parseTimeStr(" 3:10:49 ")).toBe(11449);
  });

  it("reads minutes past the hour, and a fraction of a second", () => {
    expect(parseTimeStr("103:27")).toBe(6207);
    expect(parseTimeStr("19:57.4")).toBeCloseTo(1197.4, 10);
  });

  it("is the inverse of timeStr", () => {
    for (const t of [59, 1197, 3600, 6207, 11449, 36000]) expect(parseTimeStr(timeStr(t))).toBe(t);
  });

  it("refuses what is not a time", () => {
    for (const bad of ["", "abc", "19", "1:60", "1:5", "1:02:60", "-1:00", "1::00", "1:00:00:00", "1:00 x", "1:30.", ".5:00"]) {
      expect(parseTimeStr(bad)).toBeNull();
    }
  });
});

describe("mergeRaceAnchors", () => {
  const run = (date: string, distance_m: number, duration_s: number) => ({ date, avg_hr: 180, distance_m, duration_s });
  const detected = detectAnchorRuns([run("2026-03-01", 5100, 1250), run("2026-04-12", 21300, 6300), run("2026-05-02", 8000, 2100)], 190);

  it("adds each race as an anchor with the VDOT its distance and time imply", () => {
    const out = mergeRaceAnchors([], [{ date: "2026-06-07", distance_m: 10000, duration_s: 2481 }]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ date: "2026-06-07", race: true });
    expect(out[0].vdot).toBeCloseTo(vdotFromRace(10000, 2481), 10);
  });

  it("replaces the runs detected on a race's day, and keeps the rest in date order", () => {
    const out = mergeRaceAnchors(detected, [{ date: "2026-04-12", distance_m: 21097.5, duration_s: 6207 }]);
    expect(out.map((a) => [a.date, "race" in a])).toEqual([
      ["2026-03-01", false],
      ["2026-04-12", true],
      ["2026-05-02", false],
    ]);
    expect(out[1].vdot).toBeCloseTo(vdotFromRace(21097.5, 6207), 10);
  });

  it("matches a timestamp's day, and keeps two races on one day", () => {
    const withTime = [{ ...detected[0], date: "2026-03-01T09:30:00" }];
    const out = mergeRaceAnchors(withTime, [
      { date: "2026-03-01", distance_m: 1609.344, duration_s: 330 },
      { date: "2026-03-01", distance_m: 5000, duration_s: 1240 },
    ]);
    expect(out).toHaveLength(2);
    expect(out.every((a) => "race" in a)).toBe(true);
  });

  it("returns the detected runs unchanged when there is no race", () => {
    expect(mergeRaceAnchors(detected, [])).toEqual(detected);
  });
});

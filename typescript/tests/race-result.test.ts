import { describe, it, expect } from "vitest";
import {
  checkRaceResult,
  raceDistanceLabel,
  raceDistanceMeters,
  raceVdotPreview,
  plausibleRaceVdot,
  vdotFromRace,
  RACE_VDOT_MIN,
  RACE_VDOT_MAX,
} from "../src/index";

const TODAY = "2026-12-05";

describe("checkRaceResult", () => {
  it("accepts a half marathon with its VDOT", () => {
    const r = checkRaceResult({ date: "2026-04-12", distance: "half", time: "1:43:27", name: " Spring half " }, TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ raceDate: "2026-04-12", distanceM: 21097.5, timeSeconds: 6207, name: "Spring half" });
    expect(r.value.vdot).toBeCloseTo(vdotFromRace(21097.5, 6207), 10);
  });

  it("takes any other distance in kilometres, typed or as a number", () => {
    const r = checkRaceResult({ date: TODAY, distanceKm: "15", time: "1:05:00" }, TODAY);
    expect(r.ok && r.value.distanceM).toBe(15000);
    const r2 = checkRaceResult({ date: TODAY, distanceKm: 8.05, time: "33:10" }, TODAY);
    expect(r2.ok && r2.value.distanceM).toBe(8050);
  });

  it("accepts a race on the runner's own today, and refuses tomorrow", () => {
    expect(checkRaceResult({ date: TODAY, distance: "5k", time: "22:00" }, TODAY).ok).toBe(true);
    expect(checkRaceResult({ date: "2026-12-06", distance: "5k", time: "22:00" }, TODAY)).toEqual({
      ok: false,
      error: "The race day is in the future.",
    });
  });

  it("refuses a date that is not a calendar date, or one before 2000", () => {
    for (const date of ["", "2026-02-30", "5/12/2026", 20261205, null, undefined]) {
      expect(checkRaceResult({ date, distance: "5k", time: "22:00" }, TODAY).ok).toBe(false);
    }
    expect(checkRaceResult({ date: "1999-12-31", distance: "5k", time: "22:00" }, TODAY)).toEqual({
      ok: false,
      error: "The race day is before 2000.",
    });
  });

  it("refuses a missing or out-of-range distance", () => {
    expect(checkRaceResult({ date: TODAY, time: "22:00" }, TODAY).ok).toBe(false);
    expect(checkRaceResult({ date: TODAY, distance: "ultra", time: "22:00" }, TODAY).ok).toBe(false);
    expect(checkRaceResult({ date: TODAY, distanceKm: "abc", time: "22:00" }, TODAY).ok).toBe(false);
    expect(checkRaceResult({ date: TODAY, distanceKm: "1", time: "4:00" }, TODAY)).toEqual({
      ok: false,
      error: "The distance must be between 1.5 and 100 km.",
    });
  });

  it("refuses a time it cannot read", () => {
    for (const time of ["", "22", "22:60", "fast", 1320]) {
      expect(checkRaceResult({ date: TODAY, distance: "5k", time }, TODAY).ok).toBe(false);
    }
  });

  it("refuses a time that gives a VDOT no race gives, and says which", () => {
    // A marathon time typed for a 10K, and a 5K typed a minute under the world record.
    const slow = checkRaceResult({ date: TODAY, distance: "10k", time: "4:32:10" }, TODAY);
    expect(slow.ok).toBe(false);
    if (!slow.ok) expect(slow.error).toMatch(/VDOT of \d+\.\d, outside 20 to 90/);
    expect(checkRaceResult({ date: TODAY, distance: "5k", time: "11:35" }, TODAY).ok).toBe(false);
  });

  it("keeps an empty name as none, and cuts a long one", () => {
    const r = checkRaceResult({ date: TODAY, distance: "5k", time: "22:00", name: "   " }, TODAY);
    expect(r.ok && r.value.name).toBeNull();
    const long = checkRaceResult({ date: TODAY, distance: "5k", time: "22:00", name: "x".repeat(200) }, TODAY);
    expect(long.ok && long.value.name?.length).toBe(80);
  });
});

describe("raceDistanceMeters", () => {
  it("prefers a preset key, then reads kilometres", () => {
    expect(raceDistanceMeters({ distance: "marathon" })).toBe(42195);
    expect(raceDistanceMeters({ distance: "marathon", distanceKm: "3" })).toBe(42195);
    expect(raceDistanceMeters({ distanceKm: "16.0934" })).toBe(16093.4);
    expect(raceDistanceMeters({ distanceKm: "" })).toBeNull();
    expect(raceDistanceMeters({})).toBeNull();
  });
});

describe("raceVdotPreview", () => {
  it("gives the VDOT a typed race implies, the same one checkRaceResult accepts", () => {
    const p = raceVdotPreview({ distance: "half", time: "1:43:27" });
    const r = checkRaceResult({ date: TODAY, distance: "half", time: "1:43:27" }, TODAY);
    expect(p?.plausible).toBe(true);
    expect(r.ok && p?.vdot).toBe(r.ok && r.value.vdot);
  });

  it("marks a VDOT no race gives, so a form can say so before saving", () => {
    const p = raceVdotPreview({ distance: "10k", time: "4:32:10" });
    expect(p).not.toBeNull();
    expect(p?.plausible).toBe(false);
    expect(p!.vdot).toBeLessThan(RACE_VDOT_MIN);
  });

  it("is null while the time cannot be read or the distance is missing", () => {
    expect(raceVdotPreview({ distance: "5k", time: "22" })).toBeNull();
    expect(raceVdotPreview({ distance: "5k" })).toBeNull();
    expect(raceVdotPreview({ time: "22:00" })).toBeNull();
    expect(raceVdotPreview({ distanceKm: "0", time: "22:00" })).toBeNull();
  });
});

describe("plausibleRaceVdot", () => {
  it("takes the bounds themselves and nothing outside", () => {
    expect(plausibleRaceVdot(RACE_VDOT_MIN)).toBe(true);
    expect(plausibleRaceVdot(RACE_VDOT_MAX)).toBe(true);
    expect(plausibleRaceVdot(RACE_VDOT_MIN - 0.01)).toBe(false);
    expect(plausibleRaceVdot(RACE_VDOT_MAX + 0.01)).toBe(false);
    expect(plausibleRaceVdot(Number.NaN)).toBe(false);
  });
});

describe("raceDistanceLabel", () => {
  it("names the usual distances and gives the rest in kilometres", () => {
    expect(raceDistanceLabel(21097.5)).toBe("Half marathon");
    expect(raceDistanceLabel(5000)).toBe("5K");
    expect(raceDistanceLabel(15000)).toBe("15 km");
    expect(raceDistanceLabel(8050)).toBe("8.05 km");
    expect(raceDistanceLabel(16093.4)).toBe("16.09 km");
    expect(raceDistanceLabel(15000.4)).toBe("15 km");
    expect(raceDistanceLabel(15500)).toBe("15.5 km");
  });
});

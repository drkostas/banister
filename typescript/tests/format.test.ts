import { describe, it, expect } from "vitest";
import { durationParts, durationStr, paceStr, timeStr } from "../src/format";

describe("paceStr", () => {
  it("formats sec/km as M:SS", () => {
    expect(paceStr(331)).toBe("5:31");
    expect(paceStr(300)).toBe("5:00");
    expect(paceStr(59)).toBe("0:59");
  });
  it("rounds first so :60 never renders", () => {
    expect(paceStr(299.6)).toBe("5:00");
    expect(paceStr(359.5)).toBe("6:00");
  });
});

describe("timeStr", () => {
  it("under an hour: M:SS", () => {
    expect(timeStr(1500)).toBe("25:00");
    expect(timeStr(65.4)).toBe("1:05");
  });
  it("an hour or more: H:MM:SS", () => {
    expect(timeStr(3600)).toBe("1:00:00");
    expect(timeStr(5798)).toBe("1:36:38");
    expect(timeStr(7453.4)).toBe("2:04:13");
  });
});

describe("durationParts", () => {
  it("splits a duration into whole hours and the minutes left over", () => {
    expect(durationParts(5 * 3600 + 23 * 60)).toEqual({ h: 5, m: 23 });
    expect(durationParts(45 * 60)).toEqual({ h: 0, m: 45 });
    expect(durationParts(0)).toEqual({ h: 0, m: 0 });
  });
  it("rounds the total to the minute before splitting, so 60 minutes are never left over", () => {
    // 1:59:42 is two hours to the nearest minute, not one hour and sixty minutes.
    expect(durationParts(119.7 * 60)).toEqual({ h: 2, m: 0 });
    expect(durationParts(59.6 * 60)).toEqual({ h: 1, m: 0 });
    expect(durationParts(7 * 3600 + 59 * 60 + 50)).toEqual({ h: 8, m: 0 });
  });
  it("drops the seconds when asked to round down, as a running clock does", () => {
    expect(durationParts(59 * 60 + 59, "down")).toEqual({ h: 0, m: 59 });
    expect(durationParts(119.7 * 60, "down")).toEqual({ h: 1, m: 59 });
  });
});

describe("durationStr", () => {
  it("prints hours and minutes, or minutes alone under an hour", () => {
    expect(durationStr(83 * 60)).toBe("1h 23m");
    expect(durationStr(23 * 60)).toBe("23m");
    expect(durationStr(2 * 3600)).toBe("2h 0m");
  });
  it("never prints 60 minutes", () => {
    expect(durationStr(119.7 * 60)).toBe("2h 0m");
    expect(durationStr(59.6 * 60)).toBe("1h 0m");
    expect(durationStr(7 * 3600 + 59 * 60 + 50)).toBe("8h 0m");
  });
  it("can print the hours when there are none, so a column of durations lines up", () => {
    expect(durationStr(45 * 60, { alwaysHours: true })).toBe("0h 45m");
    expect(durationStr(83 * 60, { alwaysHours: true })).toBe("1h 23m");
  });
  it("can round down", () => {
    expect(durationStr(59 * 60 + 59, { round: "down" })).toBe("59m");
    expect(durationStr(3600 + 29 * 60 + 58, { round: "down" })).toBe("1h 29m");
  });
});

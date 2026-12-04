import { describe, it, expect } from "vitest";
import { daysBetween } from "../src/dates";

describe("daysBetween", () => {
  it("counts whole days from a to b", () => {
    expect(daysBetween("2026-12-04", "2027-01-03")).toBe(30);
    expect(daysBetween("2027-01-03", "2026-12-04")).toBe(-30);
    expect(daysBetween("2026-12-04", "2026-12-04")).toBe(0);
  });

  it("counts across a daylight-saving change as a plain day", () => {
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  });

  it("⛔ does not depend on the machine's time zone", () => {
    // Samoa skipped 30 December 2011, so its local midnights on the 29th and 31st are 24 hours apart.
    const before = process.env.TZ;
    process.env.TZ = "Pacific/Apia";
    try {
      expect(daysBetween("2011-12-29", "2011-12-31")).toBe(2);
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it("reads the date part of a timestamp", () => {
    expect(daysBetween("2026-12-04T23:30:00+02:00", "2026-12-05")).toBe(1);
  });
});

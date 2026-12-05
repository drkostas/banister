import { describe, it, expect } from "vitest";
import { addDays, daysBetween } from "../src/dates";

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

describe("addDays", () => {
  it("steps whole days forward and back, across months and years", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays("2026-12-04", 0)).toBe("2026-12-04");
  });

  it("is the inverse of daysBetween", () => {
    for (const n of [-400, -30, -1, 1, 7, 365]) expect(daysBetween("2026-06-15", addDays("2026-06-15", n))).toBe(n);
  });

  it("⛔ does not depend on the machine's time zone, across a daylight-saving change", () => {
    const before = process.env.TZ;
    try {
      for (const tz of ["Asia/Tokyo", "Pacific/Apia", "America/New_York", "Pacific/Kiritimati"]) {
        process.env.TZ = tz;
        expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
        expect(addDays("2011-12-29", 1)).toBe("2011-12-30");
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it("reads the date part of a timestamp", () => {
    expect(addDays("2026-12-04T23:30:00+02:00", 1)).toBe("2026-12-05");
  });
});

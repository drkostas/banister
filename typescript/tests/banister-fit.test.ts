import { describe, it, expect } from "vitest";
import { banisterPredict, decayedLoads, fitBanister, type Anchor, type DailyLoad } from "../src/banister";

/** A repeatable week: three sessions, four rest days, slowly growing. */
const loads = (days: number): DailyLoad[] =>
  Array.from({ length: days }, (_, d) => [d, [0, 60, 0, 0, 90, 0, 140][d % 7] * (1 + d / 1000)]);

/** One of the two sums of banisterPredict, taken alone. */
const slowSum = (l: DailyLoad[], day: number, tau: number) => banisterPredict({ p0: 0, k1: 1, k2: 0, tau1: tau, tau2: 7 }, l, day);

const expectSame = (l: DailyLoad[], targets: number[]) => {
  const at = decayedLoads(l, targets);
  for (const tau of [3, 15, 42.5, 80]) {
    const fast = at(tau);
    targets.forEach((day, i) => {
      const slow = slowSum(l, day, tau);
      expect(Math.abs(fast[i] - slow)).toBeLessThanOrEqual(1e-10 * Math.max(1, Math.abs(slow)));
    });
  }
};

describe("decayedLoads", () => {
  it("gives the sums of banisterPredict on every target day, in the order asked", () => {
    expectSame(loads(400), [399, 12, 200, 200, 0, 450]);
  });

  it("does not count the target day's own load, and counts the day before", () => {
    const l: DailyLoad[] = [[4, 100], [5, 70]];
    const [day4, day5, day6] = decayedLoads(l, [4, 5, 6])(10);
    expect(day4).toBe(0);
    expect(day5).toBeCloseTo(100 * Math.exp(-0.1), 12);
    expect(day6).toBeCloseTo(100 * Math.exp(-0.2) + 70 * Math.exp(-0.1), 12);
  });

  it("reads days out of order, with gaps, repeated, before zero and between whole days", () => {
    expectSame([[30, 50], [-3, 80], [7, 20], [7, 35], [12.5, 60], [90, 10]], [100, 7, 7.5, 13, 30, -10]);
  });

  it("answers zero without loads, and nothing without targets", () => {
    expect([...decayedLoads([], [1, 2])(42)]).toEqual([0, 0]);
    expect(decayedLoads(loads(10), [])(42)).toHaveLength(0);
  });
});

describe("fitBanister", () => {
  it("finds settings that explain anchors made with known ones, and the same ones each time", () => {
    const l = loads(420).map(([d, load]): DailyLoad => [d, load * 0.3]);
    const truth = { p0: 38, k1: 0.01, k2: 0.012, tau1: 45, tau2: 8 };
    const anchors: Anchor[] = [200, 240, 275, 310, 352, 400].map((day_index) => ({ day_index, vdot: banisterPredict(truth, l, day_index) }));
    const p = fitBanister(l, anchors);
    for (const a of anchors) expect(Math.abs(banisterPredict(p, l, a.day_index) - a.vdot)).toBeLessThan(0.05);
    expect(fitBanister(l, anchors)).toEqual(p);
  }, 30_000);
});

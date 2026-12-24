import { describe, it, expect } from "vitest";
import { banisterPredict, decayedLoads, fitBanister, type Anchor, type BanisterParams, type DailyLoad } from "../src/banister";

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

const error = (p: BanisterParams, l: DailyLoad[], anchors: Anchor[]) =>
  Math.max(...anchors.map((a) => Math.abs(banisterPredict(p, l, a.day_index) - a.vdot)));
const anchorsOf = (p: BanisterParams, l: DailyLoad[], days: number[]): Anchor[] =>
  days.map((day_index) => ({ day_index, vdot: banisterPredict(p, l, day_index) }));
const DAYS = [200, 240, 275, 310, 352, 400];

describe("fitBanister", () => {
  it("finds the settings the anchors were made with, also where the old search stopped far away (#44)", () => {
    const heavy = loads(420);
    const cases: [DailyLoad[], BanisterParams][] = [
      [heavy, { p0: 38, k1: 0.01, k2: 0.012, tau1: 45, tau2: 8 }],
      [heavy, { p0: 42, k1: 0.004, k2: 0.009, tau1: 61.3, tau2: 4.7 }],
      [heavy.map(([d, load]) => [d, load * 0.3]), { p0: 38, k1: 0.01, k2: 0.012, tau1: 45, tau2: 8 }],
    ];
    for (const [l, truth] of cases) {
      const p = fitBanister(l, anchorsOf(truth, l, DAYS));
      expect(p.p0).toBeCloseTo(truth.p0, 1);
      expect(p.k1).toBeCloseTo(truth.k1, 4);
      expect(p.k2).toBeCloseTo(truth.k2, 4);
      expect(Math.abs(p.tau1 - truth.tau1)).toBeLessThan(0.2);
      expect(Math.abs(p.tau2 - truth.tau2)).toBeLessThan(0.05);
    }
  });

  it("keeps every setting inside its range when the best answer lies outside", () => {
    const l = loads(420);
    const p = fitBanister(l, anchorsOf({ p0: 60, k1: 0.0002, k2: 0.02, tau1: 95, tau2: 2 }, l, DAYS));
    const ranges = { p0: [30, 55], k1: [0.001, 5], k2: [0.001, 10], tau1: [30, 80], tau2: [3, 15] };
    for (const [key, [lo, hi]] of Object.entries(ranges)) {
      expect(p[key as keyof BanisterParams]).toBeGreaterThanOrEqual(lo);
      expect(p[key as keyof BanisterParams]).toBeLessThanOrEqual(hi);
    }
  });

  it("no settings nearby or drawn at random explain noisy anchors better", () => {
    const l = loads(420);
    const noise = [0.8, -1.1, 0.4, 1.3, -0.7, -0.2];
    const anchors = anchorsOf({ p0: 38, k1: 0.01, k2: 0.012, tau1: 45, tau2: 8 }, l, DAYS).map((a, i) => ({ ...a, vdot: a.vdot + noise[i] }));
    const wsse = (p: BanisterParams) => anchors.reduce((s, a) =>
      s + 2 ** ((a.day_index - 400) / 365) * (banisterPredict(p, l, a.day_index) - a.vdot) ** 2, 0);
    const p = fitBanister(l, anchors);
    const best = wsse(p);
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let lowest = Infinity;
    for (let i = 0; i < 400; i++) {
      const near = 0.05 * random();
      const other = {
        p0: Math.min(55, Math.max(30, p.p0 * (1 + near * (random() - 0.5)))),
        k1: Math.max(0.001, p.k1 * (1 + near * (random() - 0.5))),
        k2: Math.max(0.001, p.k2 * (1 + near * (random() - 0.5))),
        tau1: Math.min(80, Math.max(30, p.tau1 * (1 + near * (random() - 0.5)))),
        tau2: Math.min(15, Math.max(3, p.tau2 * (1 + near * (random() - 0.5)))),
      };
      const anywhere = { p0: 30 + 25 * random(), k1: 0.001 + 0.03 * random(), k2: 0.001 + 0.03 * random(), tau1: 30 + 50 * random(), tau2: 3 + 12 * random() };
      lowest = Math.min(lowest, wsse(other), wsse(anywhere));
    }
    expect(lowest).toBeGreaterThan(best - 1e-6);
  });

  it("two anchors, which many settings explain, give a finite answer near the default time constants", () => {
    const l = loads(420);
    const anchors = [{ day_index: 300, vdot: 44 }, { day_index: 400, vdot: 45 }];
    const p = fitBanister(l, anchors);
    expect(error(p, l, anchors)).toBeLessThan(1e-3);
    expect(p.tau1).toBeCloseTo(42, 0);
    expect(p.tau2).toBeCloseTo(7, 0);
  });

  it("answers without any load, and the same settings each time", () => {
    const flat = fitBanister([], [{ day_index: 10, vdot: 40 }, { day_index: 20, vdot: 40 }]);
    expect(flat.p0).toBeCloseTo(40, 6);
    expect(Object.values(flat).every(Number.isFinite)).toBe(true);
    const l = loads(420), anchors = anchorsOf({ p0: 38, k1: 0.01, k2: 0.012, tau1: 45, tau2: 8 }, l, DAYS);
    expect(fitBanister(l, anchors)).toEqual(fitBanister(l, anchors));
  });
});

import { describe, it, expect } from "vitest";
import {
  EQUAL_WEIGHTS,
  SHRINK_PRIOR_DAYS,
  calibrate,
  getActiveWeights,
  computeCorrelations,
  relativeEfficiency,
  sessionQualityByDate,
  shrunkWeights,
  type CalibrationDay,
} from "../src/calibration";

describe("relativeEfficiency", () => {
  it("is the run's factor over the median of the earlier ones, minus one", () => {
    expect(relativeEfficiency(1.1, [1.0, 0.9, 1.2])).toBeCloseTo(0.1, 10);
    // An even count takes the mean of the middle two: median of 0.9, 1.0, 1.1, 1.3 is 1.05.
    expect(relativeEfficiency(1.05, [1.3, 0.9, 1.1, 1.0])).toBeCloseTo(0, 10);
    expect(relativeEfficiency(0.95, [1.0, 1.0, 1.0])).toBeCloseTo(-0.05, 10);
  });

  it("is null with too few earlier runs", () => {
    expect(relativeEfficiency(1.0, [1.0, 1.1])).toBeNull();
    expect(relativeEfficiency(1.0, [1.0, 1.1], 2)).toBeCloseTo(1 / 1.05 - 1, 10);
  });

  it("ignores factors that are not positive, and is null for one", () => {
    expect(relativeEfficiency(1.0, [0, -1, 1.0, 1.0])).toBeNull();
    expect(relativeEfficiency(0, [1, 1, 1])).toBeNull();
    expect(relativeEfficiency(Number.NaN, [1, 1, 1])).toBeNull();
  });
});

describe("sessionQualityByDate", () => {
  const runs = [
    { date: "2026-03-01", ef: 1.0 },
    { date: "2026-03-03", ef: 1.0 },
    { date: "2026-03-05", ef: 1.0 },
    { date: "2026-03-07", ef: 1.1 },
  ];

  it("compares each run with the runs of the days before it", () => {
    const q = sessionQualityByDate(runs);
    expect(Object.keys(q)).toEqual(["2026-03-07"]);
    expect(q["2026-03-07"]).toBeCloseTo(0.1, 10);
  });

  it("leaves out runs older than the window, and the day itself", () => {
    const withOld = [{ date: "2026-01-01", ef: 5.0 }, ...runs, { date: "2026-03-07T18:00:00", ef: 9.9 }];
    const q = sessionQualityByDate(withOld, 28);
    // 1 January is 65 days before 7 March, and the second 7 March run is ignored (first one wins).
    expect(q["2026-03-07"]).toBeCloseTo(0.1, 10);
  });

  it("takes a shorter window", () => {
    // With 3 days, 7 March sees only 5 March: too few earlier runs.
    expect(sessionQualityByDate(runs, 3)).toEqual({});
    expect(sessionQualityByDate(runs, 3, 1)["2026-03-07"]).toBeCloseTo(0.1, 10);
  });
});

/** Twenty days where resting heart rate tracks the quality and the other signals are noise. */
function series(): { readiness: CalibrationDay[]; quality: Record<string, number> } {
  const readiness: CalibrationDay[] = [];
  const quality: Record<string, number> = {};
  for (let i = 0; i < 20; i++) {
    const date = `2026-04-${String(i + 1).padStart(2, "0")}`;
    const q = Math.sin(i) / 10;
    quality[date] = q;
    readiness.push({ date, hrv_z: Math.cos(i * 3), sleep_z: Math.sin(i * 7), rhr_z: q * 10 + 0.05 * Math.cos(i), bb_z: Math.cos(i * 5) });
  }
  return { readiness, quality };
}

describe("calibrate", () => {
  it("pairs each day's signals with that day's quality and runs the phase, correlations and weights", () => {
    const { readiness, quality } = series();
    const c = calibrate({ dataDays: 45, readiness, quality });
    expect(c.phase).toBe(2);
    expect(c.dataDays).toBe(45);
    expect(c.pairedDays).toBe(20);
    expect(c.correlations.rhr).toBeGreaterThan(0.95);
    const signals = {
      hrv_z: readiness.map((d) => d.hrv_z as number),
      sleep_z: readiness.map((d) => d.sleep_z as number),
      rhr_z: readiness.map((d) => d.rhr_z as number),
      bb_z: readiness.map((d) => d.bb_z as number),
    };
    const expected = computeCorrelations(signals, readiness.map((d) => quality[d.date]));
    expect(c.correlations).toEqual(expected);
    expect(c.weights).toEqual(getActiveWeights(2, expected));
    expect(c.weights.rhr).toBeGreaterThan(c.weights.hrv);
  });

  it("uses only days with all four signals and a quality", () => {
    const { readiness, quality } = series();
    readiness[0] = { ...readiness[0], bb_z: null };
    delete quality[readiness[1].date];
    const c = calibrate({ dataDays: 45, readiness, quality });
    expect(c.pairedDays).toBe(18);
  });

  it("keeps the sign of each correlation", () => {
    const { readiness, quality } = series();
    const flipped = readiness.map((d) => ({ ...d, rhr_z: -(d.rhr_z as number) }));
    expect(calibrate({ dataDays: 45, readiness: flipped, quality }).correlations.rhr).toBeLessThan(-0.95);
  });

  it("stays equal in phase 1, when forced, and below the paired-day minimum", () => {
    const { readiness, quality } = series();
    expect(calibrate({ dataDays: 20, readiness, quality }).weights).toEqual(EQUAL_WEIGHTS);
    expect(calibrate({ dataDays: 45, readiness, quality, forceEqual: true }).weights).toEqual(EQUAL_WEIGHTS);
    const gated = calibrate({ dataDays: 45, readiness, quality, minPairedDays: 21 });
    expect(gated.weights).toEqual(EQUAL_WEIGHTS);
    expect(gated.correlations.rhr).toBeGreaterThan(0.95);
    expect(calibrate({ dataDays: 45, readiness, quality, minPairedDays: 20 }).weights).not.toEqual(EQUAL_WEIGHTS);
  });

  it("gives no correlation and equal weights under ten paired days", () => {
    const { readiness, quality } = series();
    const c = calibrate({ dataDays: 45, readiness: readiness.slice(0, 9), quality });
    expect(c.pairedDays).toBe(9);
    expect(c.correlations).toEqual({ hrv: 0, sleep: 0, rhr: 0, bb: 0 });
    expect(c.weights).toEqual(EQUAL_WEIGHTS);
  });

  it("uses the caller's LASSO weights from phase 3", () => {
    const { readiness, quality } = series();
    const lasso = { hrv: 0.4, sleep: 0.3, rhr: 0.2, bb: 0.1 };
    expect(calibrate({ dataDays: 61, readiness, quality, lassoWeights: lasso }).weights).toEqual(lasso);
  });
});

describe("shrunkWeights", () => {
  const r = { hrv: 0.146, sleep: 0.004, rhr: 0.272, bb: 0.069 };
  const sum = (w: Record<string, number>) => Object.values(w).reduce((a, b) => a + b, 0);

  it("is equal weights with no paired days", () => {
    expect(shrunkWeights(r, 0)).toEqual(EQUAL_WEIGHTS);
    expect(shrunkWeights(r, Number.NaN)).toEqual(EQUAL_WEIGHTS);
  });

  it("moves toward the positive correlations as far as the paired days allow", () => {
    // 51 days against a prior of 50: each signal gets 0.25 + r * 51/101, scaled to sum to one.
    const w = shrunkWeights(r, 51);
    const pull = 51 / 101;
    const raw = { hrv: 0.25 + 0.146 * pull, sleep: 0.25 + 0.004 * pull, rhr: 0.25 + 0.272 * pull, bb: 0.25 + 0.069 * pull };
    const total = sum(raw);
    for (const k of ["hrv", "sleep", "rhr", "bb"] as const) expect(w[k]).toBeCloseTo(raw[k] / total, 12);
    expect(sum(w)).toBeCloseTo(1, 12);
    expect(w.rhr).toBeGreaterThan(w.hrv);
    expect(w.hrv).toBeGreaterThan(w.bb);
    expect(w.bb).toBeGreaterThan(w.sleep);
    // More days move it further from equal weights, toward the same order.
    expect(shrunkWeights(r, 500).rhr).toBeGreaterThan(w.rhr);
    expect(shrunkWeights(r, 10).rhr).toBeLessThan(w.rhr);
  });

  it("keeps a signal that went with worse sessions at the equal base, never below it", () => {
    const w = shrunkWeights({ hrv: 0.2, sleep: -0.4, rhr: 0.2, bb: 0 }, 1000);
    expect(w.sleep).toBeCloseTo(w.bb, 12);
    expect(w.sleep).toBeGreaterThan(0.18);
    expect(shrunkWeights({ hrv: -0.3, sleep: -0.2, rhr: -0.1, bb: -0.5 }, 1000)).toEqual(EQUAL_WEIGHTS);
  });

  it("takes the prior as days, and falls back to the default for a prior that is not a number", () => {
    expect(SHRINK_PRIOR_DAYS).toBe(50);
    expect(shrunkWeights(r, 50, 25).rhr).toBeGreaterThan(shrunkWeights(r, 50).rhr);
    expect(shrunkWeights(r, 50, 0)).toEqual(shrunkWeights(r, 50));
  });
});

describe("calibrate with weighting shrunk", () => {
  it("uses shrunkWeights over the paired days, in any phase", () => {
    const { readiness, quality } = series();
    for (const dataDays of [20, 45, 61, 200]) {
      const c = calibrate({ dataDays, readiness, quality, weighting: "shrunk" });
      expect(c.weights).toEqual(shrunkWeights(c.correlations, c.pairedDays));
    }
    const c = calibrate({ dataDays: 45, readiness, quality, weighting: "shrunk", priorDays: 10 });
    expect(c.weights).toEqual(shrunkWeights(c.correlations, 20, 10));
  });

  it("stays equal when forced and below the paired-day minimum", () => {
    const { readiness, quality } = series();
    expect(calibrate({ dataDays: 45, readiness, quality, weighting: "shrunk", forceEqual: true }).weights).toEqual(EQUAL_WEIGHTS);
    expect(calibrate({ dataDays: 45, readiness, quality, weighting: "shrunk", minPairedDays: 21 }).weights).toEqual(EQUAL_WEIGHTS);
  });

  it("leaves the default rule as it was", () => {
    const { readiness, quality } = series();
    const c = calibrate({ dataDays: 45, readiness, quality });
    expect(c.weights).toEqual(getActiveWeights(2, c.correlations));
  });
});

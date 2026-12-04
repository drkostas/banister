import { describe, it, expect } from "vitest";
import {
  applyPaceFactors,
  basePaceFromAdjusted,
  computeAdjustedPace,
  fatigueFactorCalc,
  readinessFactorCalc,
} from "../src/adjust";

describe("applyPaceFactors", () => {
  it("is the merge step computeAdjustedPace uses, for any z-score, TSB, weight and slider", () => {
    for (const z of [-1.9, -1, -0.4, 0, 0.6, 1.4]) {
      for (const tsb of [-25, -12, 0, 6, 14]) {
        for (const [wf, sf] of [[1, 1], [1.02, 0.5], [0.98, 1.5]]) {
          const combined = readinessFactorCalc(z) * fatigueFactorCalc(tsb) * wf;
          expect(applyPaceFactors(260, combined, sf)).toBeCloseTo(computeAdjustedPace(260, z, tsb, wf, sf)!, 10);
        }
      }
    }
  });

  it("scales only the change by the slider, never the base", () => {
    expect(applyPaceFactors(300, 1.04, 0.5)).toBeCloseTo(306, 10);
    expect(applyPaceFactors(300, 1.0, 2)).toBe(300);
    expect(applyPaceFactors(300, 0.97)).toBeCloseTo(291, 10);
  });
});

describe("basePaceFromAdjusted", () => {
  it("gives back the base pace applyPaceFactors started from", () => {
    for (const [base, combined, sf] of [[260, 1.02, 1.5], [284, 0.95, 1], [300, 1.08, 0.25]]) {
      expect(basePaceFromAdjusted(applyPaceFactors(base, combined, sf), combined, sf)).toBeCloseTo(base, 10);
    }
  });

  it("⛔ does not divide by the slider as a plain factor", () => {
    // 260 * (1 + 0.02 * 1.5) = 267.8. Dividing by 1.02 * 1.5 would give 175.
    expect(basePaceFromAdjusted(267.8, 1.02, 1.5)).toBeCloseTo(260, 10);
  });

  it("returns null when the factors cancel the pace out", () => {
    expect(basePaceFromAdjusted(0, 0.5, 2)).toBeNull();
  });
});

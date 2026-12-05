import { describe, it, expect } from "vitest";
import { zScore, computeReadiness } from "../src/readiness-stream";
import golden from "./readiness-stream.golden.json";

const g = golden as any;

describe("readiness stream — Python parity", () => {
  it("zScore (population std, 0 on <7 / zero-std)", () => {
    for (const c of g.z_score) expect(zScore(c.in.v, c.in.b)).toBeCloseTo(c.v, 8);
  });

  it("computeReadiness (composite, traffic light, flags, overrides)", () => {
    for (const c of g.readiness) {
      const out = computeReadiness(c.in);
      expect(out.composite_score).toBeCloseTo(c.v.composite_score, 4);
      expect(out.traffic_light).toBe(c.v.traffic_light);
      expect(out.flags).toEqual(c.v.flags);
      expect(out.hrv_z_score).toBe(c.v.hrv_z_score);
      expect(out.rhr_z_score).toBe(c.v.rhr_z_score);
    }
  });
});

// #647 — a missing night is "unknown", never green; stale nights never fire overrides.
describe("readiness — missing last night (#647)", () => {
  it("null sleep_hours → unknown, no_sleep_data, composite null (resting HR alone is not a light)", () => {
    const out = computeReadiness({ hrv_z: null, sleep_z: null, rhr_z: 1.2, bb_z: null, sleep_hours: null, body_battery_morning: null });
    expect(out.traffic_light).toBe("unknown");
    expect(out.flags).toEqual(["no_sleep_data"]);
    expect(out.composite_score).toBeNull();
  });

  it("body battery critical still forces red without a night", () => {
    const out = computeReadiness({ hrv_z: null, sleep_z: null, rhr_z: 0, bb_z: -2, sleep_hours: null, body_battery_morning: 20 });
    expect(out.traffic_light).toBe("red");
    expect(out.flags).toEqual(["no_sleep_data", "body_battery_critical"]);
  });

  it("2-of-4 never downgrades unknown to yellow", () => {
    const out = computeReadiness({ hrv_z: -1.5, sleep_z: null, rhr_z: -1.5, bb_z: null, sleep_hours: null, body_battery_morning: null });
    expect(out.traffic_light).toBe("unknown");
    expect(out.flags).toEqual(["no_sleep_data", "hrv_below_swc"]); // 2_of_4 only ever moves green → yellow
  });
});

describe("computeReadiness with personal weights", () => {
  const signals = { hrv_z: 1, sleep_z: -1, rhr_z: 0.5, bb_z: 0, sleep_hours: 7.5, body_battery_morning: 70 };
  const weights = { hrv: 0.5, sleep: 0.1, rhr: 0.3, bb: 0.1 };

  it("is the plain mean without weights, as before", () => {
    expect(computeReadiness(signals).composite_score).toBeCloseTo(0.125, 4);
    expect(computeReadiness(signals, null).composite_score).toBeCloseTo(0.125, 4);
  });

  it("weights each signal", () => {
    // 0.5 * 1 + 0.1 * -1 + 0.3 * 0.5 + 0.1 * 0 = 0.55
    expect(computeReadiness(signals, weights).composite_score).toBeCloseTo(0.55, 4);
  });

  it("scales the weights of the signals present when one is missing", () => {
    // (0.5 - 0.1 + 0.15) / 0.9
    expect(computeReadiness({ ...signals, bb_z: null }, weights).composite_score).toBeCloseTo(0.55 / 0.9, 4);
  });

  it("falls back to the plain mean when the signals present all weigh 0", () => {
    const onlySleep = { hrv_z: null, sleep_z: -1, rhr_z: null, bb_z: null, sleep_hours: 7.5 };
    expect(computeReadiness(onlySleep, { hrv: 1, sleep: 0, rhr: 0, bb: 0 }).composite_score).toBeCloseTo(-1, 4);
  });

  it("never changes the traffic light or the flags", () => {
    const low = { hrv_z: -1.5, sleep_z: -1.2, rhr_z: 0.4, bb_z: 0.2, sleep_hours: 7, body_battery_morning: 60 };
    const plain = computeReadiness(low);
    const weighted = computeReadiness(low, { hrv: 0.05, sleep: 0.05, rhr: 0.45, bb: 0.45 });
    expect(weighted.traffic_light).toBe(plain.traffic_light);
    expect(weighted.flags).toEqual(plain.flags);
    expect(weighted.composite_score).not.toBeCloseTo(plain.composite_score as number, 2);
  });
});

import { describe, it, expect } from "vitest";
import { runForwardSimulation, type SimulationSeeds, type SimulationPlanDay } from "../src/index";

// Plan days far in the future, so every day takes the future branch whatever the clock says.
const day = (i: number) => new Date(Date.UTC(2030, 0, 1 + i)).toISOString().slice(0, 10);
const RUNS = ["easy", "intervals", "rest", "long", "easy", "tempo", "rest"];

function plan(days: number): SimulationPlanDay[] {
  return Array.from({ length: days }, (_, i) => {
    const runType = RUNS[i % RUNS.length];
    return {
      id: i + 1,
      dayDate: day(i),
      runType,
      runTitle: runType,
      targetDistanceKm: runType === "rest" ? 0 : runType === "long" ? 18 : 8,
      workoutSteps: null,
      loadLevel: "normal",
      gymWorkout: null,
      completed: false,
    };
  });
}

function seeds(overrides: Partial<SimulationSeeds> = {}): SimulationSeeds {
  return {
    pmc: { ctl: 50, atl: 55, tsb: -5 },
    banister: { p0: 40, k1: 0.003, k2: 0.008, tau1: 45, tau2: 7, nAnchors: 3 },
    readiness: { compositeZ: 0, trafficLight: "green" },
    fitness: { vdotAdjusted: 45, weightKg: 75, calibrationWeightKg: 75 },
    planDays: plan(42),
    sliderMultiplier: 1,
    epocScaleFactor: 20,
    ...overrides,
  };
}

describe("runForwardSimulation fitnessOnlyVdot", () => {
  it("is never below the full model's VDOT, because fatigue only subtracts", () => {
    const days = runForwardSimulation(seeds());
    expect(days.length).toBe(42);
    for (const d of days) expect(d.fitnessOnlyVdot).toBeGreaterThanOrEqual(d.projectedVdot);
    // Training adds fatigue, so somewhere in six weeks of it the two must differ.
    expect(days.some((d) => d.fitnessOnlyVdot > d.projectedVdot)).toBe(true);
  });

  it("equals the full model's VDOT when the model has no fatigue term", () => {
    const s = seeds();
    const days = runForwardSimulation({ ...s, banister: { ...s.banister, k2: 0 } });
    for (const d of days) expect(d.fitnessOnlyVdot).toBe(d.projectedVdot);
  });

  it("follows the slider: more training gives a higher fitness-only VDOT by the end", () => {
    const easier = runForwardSimulation(seeds({ sliderMultiplier: 0.8 }));
    const harder = runForwardSimulation(seeds({ sliderMultiplier: 1.2 }));
    expect(harder[harder.length - 1].fitnessOnlyVdot).toBeGreaterThan(easier[easier.length - 1].fitnessOnlyVdot);
  });
});

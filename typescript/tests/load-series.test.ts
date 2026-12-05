import { describe, it, expect, afterEach } from "vitest";
import {
  RUN_INTENSITY,
  DEFAULT_RUN_INTENSITY,
  runIntensity,
  rawPlanLoad,
  planLoadScale,
  seriesLookbackDays,
  buildDatedLoads,
  type PlannedRun,
} from "../src/load-series";
import { addDays } from "../src/dates";
import type { DatedLoad } from "../src/projection";

const TZ = process.env.TZ;
afterEach(() => {
  if (TZ === undefined) delete process.env.TZ;
  else process.env.TZ = TZ;
});

describe("runIntensity", () => {
  it("reads the table, and 0.6 for a type it does not have", () => {
    expect(runIntensity("tempo")).toBe(1.0);
    expect(runIntensity("intervals")).toBe(1.2);
    expect(runIntensity("strides")).toBe(0.7);
    expect(runIntensity("rest")).toBe(0);
    expect(runIntensity("hill repeats")).toBe(DEFAULT_RUN_INTENSITY);
    expect(runIntensity(null)).toBe(0.6);
    expect(runIntensity(undefined)).toBe(0.6);
  });

  it("never reads a property every object has", () => {
    expect(runIntensity("constructor")).toBe(0.6);
    expect(runIntensity("toString")).toBe(0.6);
  });

  it("cannot be changed by a caller", () => {
    expect(Object.isFrozen(RUN_INTENSITY)).toBe(true);
  });
});

describe("rawPlanLoad", () => {
  it("is distance times intensity", () => {
    expect(rawPlanLoad({ runType: "long", distanceKm: 18 })).toBeCloseTo(14.4, 10);
    expect(rawPlanLoad({ runType: "unknown", distanceKm: 10 })).toBeCloseTo(6, 10);
  });

  it("is 0 for no distance, a bad one, and a rest day", () => {
    expect(rawPlanLoad({ runType: "easy", distanceKm: null })).toBe(0);
    expect(rawPlanLoad({ runType: "easy", distanceKm: -3 })).toBe(0);
    expect(rawPlanLoad({ runType: "easy", distanceKm: Number.NaN })).toBe(0);
    expect(rawPlanLoad({ runType: "rest", distanceKm: 5 })).toBe(0);
  });
});

describe("planLoadScale", () => {
  const plan = [
    { runType: "easy", distanceKm: 10 }, // 6
    { runType: "tempo", distanceKm: 12 }, // 12
    { runType: "rest", distanceKm: 0 }, // not counted
  ];

  it("is the mean recent real load over the mean raw plan load", () => {
    expect(planLoadScale([100, 0, 200, 300], plan)).toBeCloseTo(200 / 9, 10);
  });

  it("averages only the last loads above zero", () => {
    const loads = [1000, ...Array.from({ length: 30 }, () => 90)];
    expect(planLoadScale(loads, plan)).toBeCloseTo(10, 10);
    expect(planLoadScale([1000, 90, 0, 90], plan, 2)).toBeCloseTo(10, 10);
  });

  it("is 1 with no real loads or no plan loads", () => {
    expect(planLoadScale([], plan)).toBe(1);
    expect(planLoadScale([0, 0], plan)).toBe(1);
    expect(planLoadScale([100, 200], [])).toBe(1);
    expect(planLoadScale([100, 200], [{ runType: "rest", distanceKm: 0 }])).toBe(1);
  });
});

describe("seriesLookbackDays", () => {
  it("is five of the longer time constant, rounded up", () => {
    expect(seriesLookbackDays({ tau1: 42, tau2: 7 })).toBe(210);
    expect(seriesLookbackDays({ tau1: 7.3, tau2: 11.1 })).toBe(56);
  });
});

/** The series as an application built it by hand before this module, stepping local midnights. */
function previousBuilder(pmc: { date: string; daily_load: number }[], planDays: { day_date: string; run_type: string; target_distance_km: number }[], firstDate: string, raceDate: string, params: { tau1: number; tau2: number }): DatedLoad[] {
  const INTENSITY: Record<string, number> = { easy: 0.6, recovery: 0.5, tempo: 1.0, threshold: 1.0, intervals: 1.2, long: 0.8, race: 1.3, rest: 0 };
  const historicalLoadMap = new Map<string, number>();
  for (const r of pmc) {
    const load = Number(r.daily_load) || 0;
    if (load > 0) historicalLoadMap.set(r.date, load);
  }
  const recentActual = [...historicalLoadMap.values()].slice(-30).filter((v) => v > 0);
  const avgActual = recentActual.length ? recentActual.reduce((s, v) => s + v, 0) / recentActual.length : 0;
  const rawPlan = planDays.map((d) => (Number(d.target_distance_km) || 0) * (INTENSITY[String(d.run_type)] || 0.6)).filter((v) => v > 0);
  const avgRawPlan = rawPlan.length ? rawPlan.reduce((s, v) => s + v, 0) / rawPlan.length : 1;
  const scale = avgActual > 0 ? avgActual / avgRawPlan : 1;
  const planLoadMap = new Map<string, number>();
  for (const d of planDays) {
    const raw = (Number(d.target_distance_km) || 0) * (INTENSITY[String(d.run_type)] || 0.6);
    if (raw > 0) planLoadMap.set(String(d.day_date), raw * scale);
  }
  const start = new Date(firstDate + "T00:00:00");
  const end = new Date(raceDate + "T00:00:00");
  const lookbackDays = Math.ceil(5 * Math.max(params.tau1, params.tau2));
  const seriesStartMs = start.getTime() - lookbackDays * 86400000;
  const allLoads: DatedLoad[] = [];
  for (let ms = seriesStartMs; ms <= end.getTime(); ms += 86400000) {
    const dateStr = new Date(ms).toISOString().split("T")[0];
    allLoads.push({ date: dateStr, load: historicalLoadMap.get(dateStr) ?? planLoadMap.get(dateStr) ?? 0 });
  }
  return allLoads;
}

/** 120 days of real loads with gaps, then a 6-week plan whose first week overlaps them. */
function fixture() {
  const pmc: { date: string; daily_load: number }[] = [];
  for (let i = 0; i < 120; i++) {
    const date = addDays("2026-01-01", i);
    pmc.push({ date, daily_load: i % 7 === 3 ? 0 : Math.round(150 + 120 * Math.sin(i * 0.7) ** 2) });
  }
  const types = ["easy", "tempo", "rest", "intervals", "easy", "long", "rest"];
  const km = [8, 10, 0, 9, 6, 18, 0];
  const planDays = Array.from({ length: 42 }, (_, i) => ({
    day_date: addDays("2026-04-24", i),
    run_type: types[i % 7],
    target_distance_km: (i % 7 === 2 || i % 7 === 6) ? 0 : km[i % 7] + (i % 3),
  }));
  return { pmc, planDays, firstDate: "2026-03-01", raceDate: "2026-06-04", params: { tau1: 31.6, tau2: 8.2 } };
}

function build(f: ReturnType<typeof fixture>) {
  return buildDatedLoads({
    actual: f.pmc.map((r) => ({ date: r.date, load: r.daily_load })),
    plan: f.planDays.map((d): PlannedRun => ({ date: d.day_date, runType: d.run_type, distanceKm: d.target_distance_km })),
    from: f.firstDate,
    to: f.raceDate,
    params: f.params,
  });
}

describe("buildDatedLoads", () => {
  it("gives the series the hand-built version gave, on a machine running in UTC", () => {
    process.env.TZ = "UTC";
    const f = fixture();
    const before = previousBuilder(f.pmc, f.planDays, f.firstDate, f.raceDate, f.params);
    const after = build(f);
    expect(after).toHaveLength(before.length);
    after.forEach((l, i) => {
      expect(l.date).toBe(before[i].date);
      expect(l.load).toBeCloseTo(before[i].load, 9);
    });
  });

  it("⛔ gives the same series in every time zone, where stepping local midnights did not", () => {
    const f = fixture();
    process.env.TZ = "UTC";
    const utc = build(f);
    for (const tz of ["Asia/Tokyo", "Pacific/Kiritimati", "America/New_York", "Pacific/Apia"]) {
      process.env.TZ = tz;
      expect(build(f)).toEqual(utc);
    }
    // Ahead of UTC, a local midnight is still the day before in UTC, so the old loop started and
    // ended a day early and never reached the race day.
    process.env.TZ = "Asia/Tokyo";
    const old = previousBuilder(f.pmc, f.planDays, f.firstDate, f.raceDate, f.params);
    expect(old[0].date).toBe(addDays(utc[0].date, -1));
    expect(old.at(-1)!.date).toBe(addDays(f.raceDate, -1));
  });

  it("runs from the lookback before the first day to the last day, one entry a day", () => {
    const f = fixture();
    const loads = build(f);
    expect(loads[0].date).toBe(addDays(f.firstDate, -seriesLookbackDays(f.params)));
    expect(loads.at(-1)!.date).toBe(f.raceDate);
    loads.slice(1).forEach((l, i) => expect(l.date).toBe(addDays(loads[i].date, 1)));
  });

  it("takes the real load first, then the plan's scaled load, then 0", () => {
    const loads = buildDatedLoads({
      actual: [
        { date: "2026-05-02", load: 300 },
        { date: "2026-05-01", load: 100 },
        { date: "2026-05-03", load: 0 },
      ],
      plan: [
        { date: "2026-05-02", runType: "tempo", distanceKm: 10 },
        { date: "2026-05-03", runType: "easy", distanceKm: 10 },
        { date: "2026-05-04", runType: "tempo", distanceKm: 10 },
      ],
      from: "2026-05-01",
      to: "2026-05-05",
      params: { tau1: 0, tau2: 0 },
    });
    // Scale: mean of 100 and 300 over the mean of 10, 6 and 10.
    const scale = 200 / (26 / 3);
    expect(loads.map((l) => l.date)).toEqual(["2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04", "2026-05-05"]);
    expect(loads[0].load).toBe(100);
    expect(loads[1].load).toBe(300);
    expect(loads[2].load).toBeCloseTo(6 * scale, 10);
    expect(loads[3].load).toBeCloseTo(10 * scale, 10);
    expect(loads[4].load).toBe(0);
  });

  it("uses a scale the caller gives", () => {
    const loads = buildDatedLoads({
      actual: [{ date: "2026-05-01", load: 100 }],
      plan: [{ date: "2026-05-02", runType: "tempo", distanceKm: 10 }],
      from: "2026-05-01",
      to: "2026-05-02",
      params: { tau1: 0, tau2: 0 },
      scale: 3,
    });
    expect(loads[1].load).toBe(30);
  });

  it("is empty when the last day is before the start", () => {
    expect(buildDatedLoads({ actual: [], plan: [], from: "2026-05-10", to: "2026-05-01", params: { tau1: 0, tau2: 0 } })).toEqual([]);
  });
});

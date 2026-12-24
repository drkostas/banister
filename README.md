![banister](docs/images/banner.png)

# banister

[![part of soma](https://img.shields.io/badge/part%20of-soma-77c8d1)](https://github.com/drkostas/soma)

Training-model core in TypeScript for the [soma](https://github.com/drkostas/soma) ecosystem. Ported from soma's Python `training_engine` and verified against it with golden fixtures.

## Modules

**Banister fitness-fatigue model** — `p(t) = p0 + k1·Σ load·e^(-(t-i)/tau1) - k2·Σ load·e^(-(t-i)/tau2)`
- `banisterPredict(params, dailyLoads, targetDay)` — predict performance (VDOT).
- `fitBanister(dailyLoads, anchors)`: the settings that explain the anchors best, a recent anchor counting more. p0, k1 and k2 are solved directly for each pair of tau1 and tau2, so the answer is the best one inside the ranges and the same each time. On real training data its weighted squared error is 1.9034, against 1.9227 for scipy's differential evolution.

**Daniels/Gilbert VDOT** — `vdotFromRace`, `allPaces`, `hmGoalPaces`, `timeFromVdot`, `velocityAtVo2max`, `adjustVdotForWeight`. Pace ints match Python's rounding exactly.

**Personal calibration** — 4-phase readiness-weight progression: `getCurrentPhase`, `computeCorrelations`, `getActiveWeights` (equal → |Pearson r| → LASSO), with `calibrate` running them over each day's readiness and that day's session quality (`sessionQualityByDate`, a run's efficiency against the runner's recent runs). LASSO weights are computed in the consumer layer and passed in.

## The training engine (0.5.0)

The rest of soma's training engine, moved here so the web, the app and the pipeline run one implementation:

- `adjust.ts`: `readinessFactorCalc`, `fatigueFactorCalc`, `computeAdjustedPace`, `adjustStepTargets` (the merge step: readiness and fatigue turn a base pace into today's pace, and each step's targets follow).
- `forward-simulation.ts`: `runForwardSimulation`, the day-by-day projection a trajectory chart draws (VDOT, the fitness-only VDOT a rested athlete could reach, TSB, readiness, adjusted paces, HM prediction). Its input day type is exported as `SimulationPlanDay`.
- `plan-generator.ts`: the half-marathon plan builder (`generatePlan`) and its per-workout step builders.
- `fitness-stream.ts` (efficiency factor, decoupling, VO2max extraction, lap aggregation), `readiness-stream.ts` (`zScore`, `computeReadiness` with optional personal weights), `strength-load.ts` (1RM, RPE, running relevance, strength load), `body-comp.ts` (weight EMA), `weight-trend.ts`, `readiness.ts` (`readinessScore`), `freshness.ts` (is an observation still current), `dates.ts`.

Pure functions only, checked against the Python goldens. Reading the tables and storing the results stay with the application.

## Install
```
npm install banister
```

Every version from 0.7.0 on is also attached to this repository's [GitHub releases](https://github.com/drkostas/banister/releases) as the same `npm pack` tarball, which installs by its URL, for example `npm install https://github.com/drkostas/banister/releases/download/v0.7.0/banister-0.7.0.tgz`.

## Projection, pace zones and the PMC

Four modules that used to live as local copies in soma's web app (soma#835, and soma#1321 for the load series):

- `projection.ts`: `projectVdotSeries`, `projectFitnessOnlySeries`, `projectVdotAt` project a VDOT time-series over calendar dates from `DatedLoad[]` (`{ date, load }`) with the shared `BanisterParams`. `DEFAULT_BANISTER` is the projection default.
- `load-series.ts`: `buildDatedLoads` lays out those loads by day from the real loads and a plan's runs, with `planLoadScale` bringing the plan's distance times intensity (`RUN_INTENSITY`, `runIntensity`) to the units of the real loads.
- `pace-zones.ts`: the Daniels VDOT table (35 to 60) with `getBasePace(vdot, runType)`, `getHRZone(runType)` and `getHMPrediction(vdot)`; run types map to zones through `RUN_TYPE_TO_ZONE`.
- `pmc.ts`: `computeActivityLoad`, `computeTrimp`, `computePmc` (EWMA CTL/ATL/TSB, tau 42/7) and `crossModalScale`, checked against the Python load-stream golden in `tests/pmc_golden.json`.

All of it is pure. Reading activities and storing the curve stay with the application that owns the tables.

Also in the package since 0.4.0: `pacesForVdot(vdot)` (the interpolated pace set from the table) and `hmPace(paces)`; `hmSecondsFromVdot(vdot)` and `vdotFromHmSeconds(seconds)` over the Daniels equations; and `format.ts` with `paceStr` (sec/km to "M:SS") and `timeStr` (seconds to "H:MM:SS" or "M:SS"), so the web and the app print the same strings for the same numbers.

## Anchors and the daily load series (0.6.0)

- `detectAnchorRuns(runs, estimatedHrmax, hrThresholdPct?, minDistanceM?)` picks the hard runs the Banister fit anchors to (at least 90% of HRmax over at least 2 km by default), each with the VDOT its distance and time imply.
- Since 0.10.0, `mergeRaceAnchors(detected, races)` adds race results to those anchors, a race taking the place of the runs detected on its day, and `racePredictions(vdot)` gives the predicted time at 5K, 10K, the half marathon and the marathon (`RACE_DISTANCES`). `parseTimeStr` reads a typed time such as "1:43:27" back into seconds.
- Since 0.13.0, `checkRaceResult(input, today)` checks a race result as a person types it (a date, a distance from `RACE_DISTANCES` or in kilometres, a time) before it becomes an anchor, and refuses one whose VDOT is outside `RACE_VDOT_MIN` to `RACE_VDOT_MAX` (20 to 90) with a sentence a form can show. `raceVdotPreview` gives that VDOT while the form is still being filled, and `raceDistanceLabel` names a distance.
- Since 0.14.0, `shrunkWeights` and `calibrate({ weighting: "shrunk" })` give readiness weights that start equal and move toward the signals that went with better sessions only as far as the number of paired days allows. A signal that went with worse sessions keeps the equal base.
- `dailyLoadSeries(records)` builds the daily series the PMC and the fit both read. Each record is scaled by `crossModalScale` for its source, summed per day, and every rest day between the first and the last record is 0.
- `computeWeightEma(weights, span, digits)` takes `digits = null` to keep full precision, for a caller that rounds its own display.

Changes are listed in [the CHANGELOG](https://github.com/drkostas/banister/blob/main/typescript/CHANGELOG.md). MIT licensed.

## Related projects

- [soma](https://github.com/drkostas/soma) is a self-hosted dashboard for Garmin, Hevy and Strava data.
- [run-dj](https://github.com/drkostas/run-dj) picks music whose tempo fits a runner's heart rate.

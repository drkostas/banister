# Changelog

## 0.16.0

- `fitBanister` finds the best settings exactly. p0, k1 and k2 are solved directly for each pair of tau1 and tau2, and only those two are searched. The old search could stop at the edge of its ranges, with settings that explained the anchors badly although exact ones existed, and tau1 could end outside its range. Every setting now stays inside its range. The fitted numbers can change where the old search had stopped early.
- When few anchors are explained equally well by many settings, the fit takes the tau1 and tau2 nearest to those of `DEFAULT_PARAMS`.
- The option `maxIterations` has no effect any more and is marked as deprecated.

## 0.15.0

- `fitBanister` reads all anchors in one pass over the days instead of adding up every past day again for each anchor and candidate. The fitted settings are the same up to rounding. On 420 days with six anchors a fit takes 0.2 s of processor time instead of 7.4 s, and the difference grows with the number of days and anchors.
- `decayedLoads(dailyLoads, targetDays)` is that pass. It returns a function that gives, for a time constant, the decayed load on each target day, the same sums `banisterPredict` takes. Use it to predict many days with the same loads.

## 0.14.0

- `shrunkWeights(correlations, pairedDays, priorDays?)`: readiness weights that start at equal weights and move toward the signals that went with better sessions only as far as the evidence allows. Each signal counts 0.25 plus its positive correlation times `pairedDays / (pairedDays + priorDays)`, scaled to sum to one, with `SHRINK_PRIOR_DAYS` (50) as the default prior. A signal that went with worse sessions keeps the equal base. In a walk-forward test on one runner's 62 run days it ranked the held-out runs better than equal weights in 80 to 94% of resamples, while weighting by |r| did no better than equal weights.
- `calibrate` takes `weighting: "shrunk"` (and `priorDays`) to use it in any phase. `forceEqual` and `minPairedDays` still apply. The default rule is unchanged.

## 0.13.0

- `checkRaceResult(input, today)`: a race result as a person types it, accepted with its distance in metres, its time in seconds and its VDOT, or refused with a sentence a form can show. The date must be a calendar date from 2000 to `today`, the distance a key of `RACE_DISTANCES` or 1.5 to 100 km, the time one `parseTimeStr` reads, and the VDOT between `RACE_VDOT_MIN` and `RACE_VDOT_MAX` (20 and 90). A name is trimmed and cut at `RACE_NAME_MAX` (80) characters. A web form and a phone form of the same app then share one rule.
- `raceVdotPreview(input)`: the VDOT the typed distance and time imply, and whether a real race gives it, to show before the result is saved. Null while the time cannot be read or the distance is missing.
- `raceDistanceMeters(input)`, `plausibleRaceVdot(vdot)` and `raceDistanceLabel(meters)`: the pieces the check uses, for a caller that shows them on their own.

## 0.12.0

- `buildDatedLoads(input)`: the daily load series a Banister projection reads, one entry per calendar day from the lookback before the first day to the last. Each day takes the real load when there is one above zero, else the plan's scaled load, else 0. The dates are stepped as dates, so the series is the same in every time zone. Stepping local midnights and reading their UTC dates started and ended a day early anywhere ahead of UTC.
- `planLoadScale(actualLoads, plan, recentLoads?)`: the factor that brings plan loads (distance times intensity) to the units of the real loads, as the mean of the last 30 real loads above zero over the mean raw plan load. It is 1 when either side has none.
- `RUN_INTENSITY`, `DEFAULT_RUN_INTENSITY`, `runIntensity(runType)` and `rawPlanLoad(run)`: the intensity of each run type, which `runForwardSimulation` already used privately, so every caller scales a plan the same way. `seriesLookbackDays(params)` and `LOOKBACK_TAUS` give the lookback.
- `addDays(date, n)`: a YYYY-MM-DD date n days away, stepped between UTC midnights like `daysBetween`. The plan generator uses it in place of its own copy.

## 0.11.0

- `computeReadiness(signals, weights?)` takes personal weights for its composite score, for example from `calibrate`. The weights of the signals present are scaled to sum to one, so a missing signal leaves the score to the others. Without weights every signal counts the same, as before, and the traffic light and its flags never depend on them.
- `relativeEfficiency(ef, priorEfs, minPrior?)`: how a run went against the runner's own recent runs, as its efficiency factor over the median of the earlier ones, minus one. Null with fewer than three earlier runs by default.
- `sessionQualityByDate(runs, windowDays?, minPrior?)`: that quality for each run day, against the runs of the 28 days before it by default.
- `calibrate(input)`: the personal calibration from readiness and session quality. It pairs each day's four z-scores with that day's quality, then runs `getCurrentPhase`, `computeCorrelations` and `getActiveWeights`, and returns the phase, the weights, the signed correlations and the number of paired days. `minPairedDays` keeps equal weights until that many days back them.

## 0.10.0

- `racePredictions(vdot, distances?)`: the race time a VDOT predicts at each distance, through `timeFromVdot`. By default the distances are `RACE_DISTANCES` (5K, 10K, the half marathon and the marathon), and each comes with a key, a label and its length in metres.
- `parseTimeStr(text)`: a typed time such as "43:27" or "1:43:27" as seconds, the inverse of `timeStr`, or null when the text is not a time.
- `mergeRaceAnchors(detected, races)`: race results added to the anchor runs `detectAnchorRuns` found, each with the VDOT its distance and time imply. On a day with a race, the race takes the place of the runs detected that day, because its distance is the course's rather than a GPS track's.

## 0.9.0

- `runForwardSimulation` gives each day a `fitnessOnlyVdot` beside `projectedVdot`. It is `projectFitnessOnlySeries` over the same loads (the warm start, and the plan loads with the slider applied), so a chart can draw the fresh-legs VDOT for a plan and it moves with the slider as the full model's VDOT does. It is never below `projectedVdot` while no load is negative.

## 0.8.0

- `durationStr(totalSec, opts)`: a duration as "1h 23m", or "23m" under an hour. The total is rounded to the minute before it is split, so a duration just under the hour prints "2h 0m" and never "1h 60m". `round: "down"` drops the seconds instead, as a running clock does, and `alwaysHours` prints "0h 45m" so a column of durations lines up.
- `durationParts(totalSec, round)`: the whole hours and the minutes left over (always 0 to 59), for a caller that spells the duration its own way.

## 0.7.0

- `applyPaceFactors(basePace, combinedFactor, sliderFactor)`: the merge step of `computeAdjustedPace` on its own, for a caller that already holds the readiness, fatigue and weight factors rather than the z-score and TSB.
- `basePaceFromAdjusted(adjustedPace, combinedFactor, sliderFactor)`: its inverse, the base pace an adjusted pace came from, or null when the factors cancel the pace out.
- `daysBetween` counts between UTC midnights, so its answer no longer depends on the time zone of the machine running it. It also reads the date part of a timestamp. The forward projection uses it instead of a private copy.

## 0.6.1

- The npm package has a README (the npm page was empty), including the 0.6.0 additions.

## 0.6.0

- `detectAnchorRuns`: picks the maximal-effort runs (at least 90% of HRmax over at least 2 km by default) the Banister fit anchors to, each with its VDOT.
- `dailyLoadSeries`: the daily load series the PMC and the Banister fit read, with each source's cross-modal scale applied, summed per day and rest days filled with 0.
- `computeWeightEma` takes an optional `digits` (2 by default). `null` keeps full precision for a caller that rounds its own display.

## 0.5.1

Earlier releases have no changelog.

# Changelog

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

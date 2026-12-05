# Changelog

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

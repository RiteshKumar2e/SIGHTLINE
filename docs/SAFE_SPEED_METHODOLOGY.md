# How the speed is calculated

The recommendation is the highest speed from which a vehicle can stop within the road the camera has verified, and no
more than a bend or a posted limit allows. There are no learned weights in this step. The code is in
`backend/src/services/safety`.

## What each speed means

| Name | Meaning | It is not |
|---|---|---|
| Recommended maximum | Highest speed that stops within the credited distance | A legal limit, or a speed to aim for |
| Posted limit | Entered by the user. Signs are not read | A safe speed |
| Vehicle speed | From a satellite receiver, sensor or log | Derived from the picture |
| Typed speed | A hypothetical value, always labelled | A measurement |
| Speed without the margin | What the best estimate would allow. Used for the critical state | Advice |

## Stopping

```
d(v) = v t + v² / (2 g (μ + G))        d: distance   v: speed   t: reaction time   μ: friction   G: gradient
v_sight = the largest v with d(v) + 5 m <= credited distance
```

| Value | Default | Basis |
|---|---|---|
| Reaction time t | 2.5 s | IRC 73-2023, clause 5.3.2 |
| Friction μ | 0.40 at 20 km/h to 0.35 at 80 km/h and above | IRC 66-1976, Table 1. Range kept in IRC 73-2023 |
| Gap left after stopping | 5 m | Assumption |
| Gradient G | 0 | Entered by the user. Downhill lengthens the distance, uphill is not credited |

Friction is a declared scenario. A camera cannot measure it. At 80 km/h Table 1 of IRC 66 prints 118 m, although its
own parts add up to 128 m. SIGHTLINE follows the formula.

**Example.** 60 km/h is 16.67 m/s. Friction at that speed is 0.36. Reaction: 16.67 x 2.5 = 41.7 m. Braking:
16.67² / (2 x 9.81 x 0.36) = 39.3 m. Together 81 m, and 86 m with the gap of 5 m. If the camera reports 60 m of clear
road, the margin credits 27 m, which supports 23 km/h. Without a margin, 60 m would support 46 km/h.

## Bends

`v_bend = √(g (e + f) / κ)` with side friction f = 0.15 (IRC 73-2023), superelevation e = 0 unless entered, and κ the
tightest curvature consistent with the estimate.

## Recommendation

```
credited distance = 1 / (ρ + 1.5 q / h)        see UNCERTAINTY_MODEL.md
recommendation    = min(v_sight, v_bend, posted limit or ceiling of 80 km/h)
```

Examples at level ground with the default values:

| Credited distance | 15 m | 20 m | 30 m | 40 m | 49 m |
|---|---|---|---|---|---|
| Recommended speed | 12 km/h | 17 km/h | 26 km/h | 33 km/h | 39 km/h |

The default margin never credits more than 49 m, whatever the camera reports. Advice on a clear straight road is
therefore low, and lower still when the estimate itself is shorter. This is the price of the measured errors. It means
SIGHTLINE in its present form cannot replace a speed limit on an open road.

## Over time

- Advice falls at once and rises by at most 3.6 km/h per second, after three good frames in a row.
- When the road is lost, the last credited distance is used up at the vehicle's speed for at most three seconds. The
  advice can only fall during that time, and is labelled as held.
- After that, or when no road was ever verified, there is **no number**. Nothing stands in for it.

## Risk

Risk compares the vehicle's speed with the current frame, not with the smoothed advice.

| State | Rule |
|---|---|
| Critical | Faster than the best estimate supports, before any margin |
| High risk | Faster than the conservative limit |
| Caution | Above 85 % of the conservative limit |
| Normal | Below that |
| Insufficient information | No speed input, or the evidence was rejected |

## Vehicle speed

| Source | Treatment |
|---|---|
| Satellite receiver of the phone | Measured. Rejected when the position is worse than 50 m or the reading is older than 3 s |
| Vehicle sensor through the API | Measured. Expires after 3 s |
| Log file of a recording | Measured. Gaps stay gaps |
| Typed in | Always labelled as entered by the user. Never mixed with a measurement |

When two measured sources differ by more than 10 km/h, the higher one is used and the difference is shown.

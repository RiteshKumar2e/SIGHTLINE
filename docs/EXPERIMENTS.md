# Experiments

Reference data is KITTI raw: laser range along the path the vehicle later drove, its measured speed, and curvature from
its inertial unit. The recordings are German. Nothing here shows how SIGHTLINE performs on Indian roads.

| Set | Recordings | Use |
|---|---|---|
| Design | 6 | First version |
| Held out | 14 | First test. It exposed a problem with camera tilt, and then became development data |
| Confirmation | 11 | Fetched after the design was final. Scored once, on 10 December 2026 |

## Question

In which domain should the distance error of a flat-ground camera be calibrated, when the result must be a lower bound
for a speed? The claim was that a margin in inverse distance holds its target, also far away.

## Result: the claim failed

Confirmation set, 220 frames, of which 146 had a settled reference, α = 0.1, target 90 %. Intervals resample whole
recordings.

| Margin | Held | 95 % interval | Median credit |
|---|---|---|---|
| None | 66.4 % | 51.9 to 78.3 % | 29.1 m |
| Fixed cut of 20 % | 74.0 % | 60.0 to 83.9 % | 23.3 m |
| Conformal, distance, additive | 78.8 % | 65.7 to 87.9 % | 13.5 m |
| Conformal, distance, relative | 74.7 % | 60.3 to 85.0 % | 23.0 m |
| **Conformal, inverse distance (used)** | **71.9 %** | 56.9 to 83.8 % | 25.7 m |
| Normal distribution, inverse distance | 91.8 % | 76.6 to 99.3 % | 17.2 m |

- The first test gave 87.1 % (74.0 to 97.2 %) for the used margin, with calibration on the other recordings.
- For estimates beyond 45 m it held in 53 % of frames on the confirmation set, against 86 % under 25 m.
- The normal distribution reached the target by being much wider, with a credit of 17 m. It was not chosen afterwards,
  because choosing on the confirmation set would make this test worthless.
- Of 11 recordings, 2 had no settled reference. None was a rural road by the KITTI category.

## Is the speed useful?

140 frames with a known reference speed, 35 of them unsafe.

| Method | Unsafe speeds found | Safe speeds flagged |
|---|---|---|
| Fixed limit 50 km/h | 5.7 % | 0 % |
| Vision without margin | 45.7 % | 50.5 % |
| SIGHTLINE, α = 0.1 | 51.4 % | 59.0 % |

It finds far more unsafe speeds than a fixed limit, and also flags more than half of the safe ones. A warning system
with this share of false alarms would be switched off.

## Objects

Both detectors against the KITTI object labels, 480 frames from 21 recordings, threshold 0.35. The rules were fixed before
the run and are written in `experiments/detection.py`. Objects count from 25 px height, up to 50 m, not cut off.

| Group | Labels | Found, full | Found, fast (live) | Precision, full and fast |
|---|---|---|---|---|
| Vehicles | 776 | 80.0 % | 64.7 % | 80.3 % and 75.8 % |
| People on foot | 27 | 29.6 % | 22.2 % | 17.8 % and 15.0 % |
| Cyclists | 42 | 38.1 % | 31.0 % | Not counted |

Within 20 m the full detector found 96.9 % of vehicles, 5 of 11 people and 15 of 20 cyclists. Beyond 20 m it found 1 of 22
cyclists. There are few labelled people, KITTI leaves some objects unlabelled, and the labels are outlines of 3D boxes,
so precision and the share of people found may be too low. How much was not examined. The result is still
far from what a warning about people would need.

## Road area and weather

Road area on 120 labelled KITTI images. Weather is **synthetic**, on 40 of them. "Advice raised" is the share of accepted
frames in which the advice was more than 2 km/h higher than in the clean picture.

| Picture | Overlap (IoU) | Road found | Rejected | Advice raised |
|---|---|---|---|---|
| Clean | 0.742 | 78.2 % | 0 % | 0 % |
| Fog, 200 m | 0.543 | 57.2 % | 30.0 % | 14.3 % |
| Fog, 100 m | 0.499 | 50.9 % | 47.5 % | 28.6 % |
| Fog, 50 m | 0.437 | 44.7 % | 40.0 % | 20.8 % |
| Night | 0.637 | 66.5 % | 72.5 % | 18.2 % |
| Rain | 0.515 | 53.2 % | 12.5 % | 17.1 % |
| Strong blur | 0.234 | 24.4 % | 95.0 % | 0 % |

**Worse weather sometimes raised the advice**, where an obstacle or road edge was lost and the picture was still accepted.
The fog range was found in 32 to 70 % of fog frames, with a median error of 18 to 37 %. The run used the Python version
with the full networks.

## Parts

| Configuration | Held | No estimate, of 220 |
|---|---|---|
| As shipped | 71.9 % | 20 |
| Without the second look at far road | 83.2 % | 52 |
| Without the object detector | 71.0 % | 21 |
| With depth cross-check | 73.3 % | 20 |
| Straight corridor | 74.0 % | 20 |
| Fixed horizon | 74.7 % | 20 |
| Horizon from each frame alone | 76.6 % | 21 |

- **Bends:** the curvature bound held in 69.1 % of 139 frames. In 53 frames with bends under 300 m radius, the estimate
  was at 31 % of the true curvature (median), so sharp bends look gentler than they are.
- **Obstacles:** within 40 m, 42 % of 19 were recognised.

## Speed on the development machine

AMD Ryzen 3 3200U, two cores, 10 GB of memory, no usable graphics processor. See [TEST_RESULTS.md](TEST_RESULTS.md).

## Repeat

Python is needed only here. The scripts use the frozen Python version of the method in `experiments/reference`.
`backend/tests/parity.test.ts` checks that the TypeScript version gives the same numbers.

```powershell
pip install -r experiments/requirements.txt
python experiments/tools/fetch_kitti_subset.py            # add --confirm for the confirmation recordings
python experiments/run_perception.py
python experiments/evaluate.py                            # writes experiments/results/kitti.json
python experiments/tools/fetch_kitti_labels.py
python experiments/detection.py                           # objects
python experiments/tools/fetch_kitti_road.py
python experiments/conditions.py                          # road area and weather
```

The published numbers are in `experiments/results/confirmation_2026-12-10.json`. **Do not tune anything on the
confirmation recordings.** A new claim needs new recordings.

# Uncertainty model

## Why inverse distance

On flat ground a point at distance d appears below the horizon by an angle of about h / d, with h the height of the
lens. A small tilt error therefore shifts the inverse distance ρ = 1 / d by almost the same amount at every distance,
while the error in metres grows with the square of the distance. At 50 m and a lens height of 1.3 m, half a degree of
tilt turns the estimate into 75 m or 37 m.

## Margin

For each calibration frame the score is the tilt that would explain the error: `s = h (ρ_true − ρ_estimated)`. With q
the ⌈(n + 1)(1 − α)⌉-th smallest of n scores, the credited distance is `1 / (ρ + q / h)`. This is split-conformal
prediction, used on one side only. If new frames come from the same source as the calibration frames, the credited
distance exceeds the true one in at most a share α of them.

- α = 0.1 is divided equally between distance and curvature.
- Scores: 523 frames from 28 recordings. The distance quantile is 17.7 mrad, about one degree of tilt.
- q is multiplied by 1.5 for cameras other than the one in KITTI. **This factor is an assumption.**
- The fast networks have their own scores and never receive a smaller margin than the full ones.

## The assumption that failed

Frames from a new road do not come from the same source as the calibration frames. On 11 recordings kept back for one
final check, the bound held in **71.9 %** of frames (95 % interval 56.9 to 83.8 %) where 90 % was intended. One
recording had no frame inside the bound. The interface, the reports and this repository state that result wherever the
margin is mentioned. The margin of 1.5 was not part of that check.

## What the model covers, and what it does not

| Source of error | Covered |
|---|---|
| Tilt, horizon, small segmentation errors | Yes, as far as calibration recordings show them |
| Wrong lens height or field of view | No. Marked as low confidence until the user confirms a measurement |
| Crests and dips | No. Flat ground is assumed |
| A missed obstacle | Only as far as it occurred in calibration. 42 % of 19 obstacles within 40 m were recognised |
| Friction, reaction time, gradient | No. They are declared values |
| Fast networks, Indian roads | Not measured |

## States

| State | Meaning |
|---|---|
| `VALID_ESTIMATE` | Every input was present and passed its checks. It does not mean that the road is safe |
| `LOW_CONFIDENCE` | A speed is given, with the reasons for doubt beside it |
| `INSUFFICIENT_DATA` | No speed is given |
| `SENSOR_UNAVAILABLE` | The camera delivers nothing |
| `PROCESSING_ERROR` | The server could not analyse the frame |

A frame is rejected when no road is recognised ahead, the mean road score is under 0.8, the picture is blurred, contrast
is low without a measurable fog range, or it is too dark for the headlight assumption. A rejected distance can still
lower the advice. It can never raise it.

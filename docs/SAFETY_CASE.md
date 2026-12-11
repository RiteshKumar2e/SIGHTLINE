# Safety case

**Conclusion: SIGHTLINE is not safe to use for choosing a speed in traffic.** This document shows which arguments hold,
and which do not. It follows the idea of ISO 21448 (safety of the intended functionality) but is no assessment under
that standard.

## Permitted use

Research, demonstration, analysis of recordings. In a vehicle only with a separate driver who does not look at it, and
an operator in the passenger seat.

## Hazards

| No. | Hazard | Cause | Measure | Enough? |
|---|---|---|---|---|
| H1 | Advice is too high | Distance overestimated | Calibrated margin, factor 1.5, limit by fog and headlights | **No.** 71.9 % instead of 90 % |
| H2 | Advice is too high | Obstacle missed | Road edge and optional depth as further cues | **No.** 42 % recognised |
| H3 | Advice is too high in a bend | Curvature underestimated | Own margin, low side friction | **No.** 69 % of frames |
| H4 | Old advice is shown as current | Delay, lost connection, frozen camera | Age of each result, advice held for 3 s at most, stall detection | Yes, tested |
| H5 | Missing value looks like a good value | Software error | `null` through the whole system, separate states | Yes, tested |
| H6 | Wrong vehicle speed | Poor reception, typing error | Accuracy and age limits, higher of two sources, labelled | Mostly |
| H7 | Driver is distracted | Interface in view | Large value, few tones, cooldown, sound off until enabled | Not studied |
| H8 | Driver relies on it | Trust after good results | Warnings in the interface and reports, no safe or green state | Not studied |
| H9 | Too many warnings are ignored | 59 % of safe speeds flagged | Confirmation, cooldown | **No** |
| H10 | Wrong mounting | Height or tilt | Low confidence until confirmed | Partly |

## What must be shown before any road use

1. A bound that holds on unseen **Indian rural** recordings, judged per recording and not per frame.
2. Recognition of people, animals and vehicles at the distances the advice depends on.
3. A share of false alarms that drivers accept.
4. Delay from capture to advice included in the reaction time.
5. A study with drivers on distraction and reliance, with ethics approval.

Steps 1 and 2 are prepared in [PILOT_PLAN.md](PILOT_PLAN.md).

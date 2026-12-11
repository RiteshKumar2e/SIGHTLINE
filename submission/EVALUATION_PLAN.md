# Evaluation plan

| Question | Measure | Data | State |
|---|---|---|---|
| Is the credited distance really clear? | Share of frames inside the bound, by recording | KITTI, 11 sealed recordings | Done. 71.9 %, target 90 % missed |
| Is it useful? | Unsafe speeds found, safe speeds flagged | Same | Done. 51.4 % and 59 % |
| Which part matters? | Remove one part at a time | Same | Done |
| Does it run on a common laptop? | Frames per second, delay, memory | Live test | Done |
| Does it hold in India? | Sections inside the bound | 30 sections, 10 sealed | Planned, see `docs/PILOT_PLAN.md` |
| Can an engineer use it? | Five engineers find the five shortest places in a report | Pilot recordings | Planned |

Rules: targets and split are fixed before recording. The sealed part is scored once. Every result is published.

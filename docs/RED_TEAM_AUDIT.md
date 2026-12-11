# Critical review

Questions a sceptical jury, engineer or attacker would ask, with honest answers. December 2026.

| Question | Answer | Follow-up |
|---|---|---|
| Your main claim failed. Why continue? | The method, the test and the tool to repeat it are the result. A margin from 20 recordings does not carry to new roads, and published systems rarely report that | More recordings, calibration per recording |
| Why not simply use the margin that reached 90 %? | It was seen on the same test. Choosing it now would be fitting to the test | Test it on new recordings |
| What is new? | The pipeline is not new. The compared calibration domains, under one rule and on unseen recordings, are the contribution | `research/NOVELTY_ASSESSMENT.md` |
| Does it work in India? | Unknown. On a mountain sample it saw no road in 16 frames | Pilot with reference distances |
| Advice of 39 km/h on an open road is useless | As an in-car adviser, yes. For finding places where sight is short, the order of places matters more than the exact value | Roadside survey as first use |
| A fixed limit costs nothing | It found 5.7 % of unsafe speeds, SIGHTLINE 51.4 %, with 59 % false alarms. Neither is good enough | Report both numbers together |
| Two seconds of delay at 60 km/h? | 33 m of travel, not included in the reaction time | Faster processor, include delay |
| Can it be fooled by a wet road, glare or shadow? | Probably. Low contrast and darkness are rejected, reflections are not | Collect such cases |
| Can a user overrule the safety values? | Yes, within limits, and the report states every value used | Keep |
| Can I crash it with a file? | Invalid files are refused. A hanging or crashing inference worker is restarted | Tested |
| What if the database is gone? | Monitoring continues and says history is waiting | Tested with a stand-in |
| Are numbers in the interface invented? | No. Missing values are shown as missing. Typed speeds are labelled | Enforced by tests |

## Defects found and corrected during this review

- History blocked when the database was missing. It now runs beside monitoring.
- The cookie notice covered the Start button on phones.
- A satellite speed was accepted without its accuracy.
- Advice could be held without a time limit while the road was not visible. It now ends after three seconds.
- Events were recalculated in the browser and could differ from the report. Now the server stores them once.

# Project audit, December 2026

State of the repository before the last stage of work, and what became of each finding.

| Severity | Finding | Now |
|---|---|---|
| Critical | Safety margin holds in 71.9 % of unseen frames, target 90 % | **Open.** Stated everywhere, needs Indian reference data |
| Critical | Advice could be held without an end while no road was seen | Fixed. Ends after 3 s |
| High | 58 % of near obstacles missed in the test | **Open** |
| High | History in a local SQLite file instead of Turso | Fixed in code. Not yet run against Turso |
| High | A missing database would have stopped monitoring | Fixed |
| High | Satellite speed used without its accuracy or age | Fixed |
| High | A hanging network would block the server forever | Fixed. Restart after 90 s |
| High | No road recognised on the mountain clip | **Open** |
| Medium | Events recalculated in the browser, could differ from the report | Fixed. Stored once by the server |
| Medium | No limit on requests, no request numbers | Fixed |
| Medium | Segmentation, weather and object detection never evaluated | Fixed, see EXPERIMENTS.md |
| Medium | Cookie notice covered the Start button on phones | Fixed |
| Medium | Phone never tried on a real device | **Open** |
| Low | Only averages for processing time | Fixed. Median, P95 and P99 |
| Low | Test tools with known weaknesses (vitest 3) | **Open**, not part of the product |
| Low | Own icons instead of Lucide | **Open**, package could not be installed |

Working at that time and kept: networks in a worker thread, camera handling, safety engine with comparison to the
Python version, sign-in, reports, all nine pages.

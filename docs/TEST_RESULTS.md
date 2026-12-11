# Test results

Development laptop: AMD Ryzen 3 3200U, 10 GB memory, Windows 11, Node.js 22.12, processor only. 11 December 2026 unless
another date is given.

## Automated

| Command | Result |
|---|---|
| `npm test` | Types clean, backend 60 of 60, interface 51 of 51 |
| `npm run build` | Passed. Interface 456 kB of script, 142 kB compressed |
| `npm run dev` | Both servers started, page and API answered, without Turso values |
| `npm audit`, production packages | Backend 0. Frontend 3 high through `ws`, not part of the browser bundle |

The tests use an in-memory database with the same SQL.

**Turso, the real database:** tables created, sample analysed (8 frames, 2 events), server restarted, the same session read
again, reports in all four formats, session deleted. All passed. A query took about 100 ms. Lost connections were tested
with the stand-in only.

## Browser

Chrome, controlled by a script, with the real networks and the test database.

| Check | Result |
|---|---|
| 11 pages in 11 sizes, 360x800 to 1920x1080, repeated after the redesign of 11 December 2026 | No sideways scrolling, no console errors of the application, no touch target under 44 px on phones |
| Contrast, names of controls, headings, double ids, on 11 pages in 2 sizes, repeated after the redesign | One separator below 4.5:1 and the hidden names of the collapsed menu were found and corrected. Text contrast 4.5:1 or better |
| Keyboard, up to 60 steps on each page | Focus always visible, no trap |
| Live: start, pause, resume, stop, record, test footage, second window | Passed. A second window is refused |
| Database lost during a session | Monitoring continued, history waited and was written afterwards |
| No database at all | Live monitoring works, other pages name the cause |

## Live performance

| Run | Frames | Rate | Inference | Capture to result | Memory |
|---|---|---|---|---|---|
| 8 minutes, 1366x768 | 1355 | 1.7 to 3.2 a second | Median 267 ms | Not recorded | 272 to 298 MB, not growing |
| Short run | 13 | 2.3 a second | Median 356, P95 1023 ms | Median 883, P95 2020 ms | Not recorded |
| 10 minutes, emulated phone over HTTPS, earlier version | 1380 | 1.1 to 3.9 a second | 220 to 1127 ms | 519 to 1908 ms | 168 to 269 MB |
| Real webcam, earlier version | Not counted | 1.2 to 3.6 a second | 209 to 509 ms | 500 to 1500 ms | Not recorded |

Processor load was 26 to 49 % in the 8-minute run. Start of the server to the first analysis took 1.2 s, and recovery
after a restart 2.9 s (both earlier version).

## Samples, first 8 seconds, 16 frames each

| Clip | Frames with advice | Median advice |
|---|---|---|
| KITTI, Karlsruhe | 16 | 16 km/h |
| Mountain road, Uttarakhand | 0. No usable road recognised | None |
| Fog at night | 16, all low confidence | 18 km/h |

## Accuracy

**Failed.** The margin held in 71.9 % of unseen frames, target 90 %. See [EXPERIMENTS.md](EXPERIMENTS.md).

## Not tested

An outage of the real Turso, a real phone, Firefox, Safari, a moving vehicle, screen readers, more than ten minutes without a break.

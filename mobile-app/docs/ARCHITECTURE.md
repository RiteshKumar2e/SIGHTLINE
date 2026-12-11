# Architecture

## Two modules

`engine` is plain Kotlin without Android. Everything that decides something lives here, so it is tested on a computer in seconds.
`app` is Android: camera, location, storage, sound, screens.

```
engine/  vision    camera model, pixels, road end, curvature, light and fog
         ml        network files, checksums, tensors, pre- and postprocessing
         safety    stopping distance, friction, margins, advice, behaviour over time
         risk      analysis of one picture, tracking, events, settings, what may be shown now
         sensor    whether a GPS reading may be used, camera tilt from gravity
         alert     which event makes a sound
         perf      how often to look, measured times
app/     camera    CameraX
         location  GPS, gravity sensor
         ml        maps the networks into memory
         monitor   the running session, foreground service
         data      Room database, settings
         alerts    tones, notifications
         perf      processor, memory, battery, heat
         reports   PDF and CSV
         design    colours, type, icons, building blocks
         features  screens and view models
```

## One picture

1. CameraX delivers pictures at 1280 x 720 on the camera thread. `Monitor.onFrame` counts each one.
2. If an analysis is running, or the next one is not due yet, the picture is let go. There is no queue, so a slow phone gets fewer
   results but never old ones. "Let go while busy" is counted and shown.
3. Otherwise the planes are copied into reused arrays, the camera gets its memory back, and the analysis thread takes over: YUV to an
   upright BGR picture, then 960 px along the long side.
4. `Analyzer` assesses light, fog and blur; the road network marks road and lane lines; the detector finds people, animals and vehicles.
5. Geometry turns that into a clear distance, a bend and their limits. `recommend` takes the lowest speed that any limit allows, at the
   cautious end of each interval.
6. `TemporalGuard` lets advice fall at once, rise slowly, and end three seconds after the road was last verified.
7. `EventEngine` opens and closes events, `AlertPolicy` picks at most one sound, the store queues what changed.
8. The screen asks `liveAdvice` what may be shown. A result older than 2.5 s, counted from the moment the picture was taken, gives no
   number. So does a paused, blocked or failed camera.

## States

| State | Meaning |
| --- | --- |
| `VALID_ESTIMATE` | Every input was present and passed its checks. Does not occur at present, because the networks were not checked against measured distances |
| `LOW_CONFIDENCE` | A speed with named doubts |
| `INSUFFICIENT_DATA` | No speed, with the reason |
| `SENSOR_UNAVAILABLE` | No camera, or no permission |
| `PROCESSING_ERROR` | A network is damaged, memory ran out, or five pictures in a row failed |

Low confidence cannot raise a speed: the margin is only ever added to the inverse distance, the cheaper networks never get a smaller
margin than the full ones, and a rejected estimate can lower the held advice but not raise it. `SafetyTest` checks this.

## Choices

- **Processor only.** Phones differ widely in their accelerators, and results must be the same everywhere. Up to four threads, without
  busy waiting, to keep heat down.
- **Networks are mapped, not copied.** They stay uncompressed in the installed file and are read in place after their checksum is verified.
- **No OpenCV.** The six operations needed are in `Pixels.kt`. The alternative adds about 10 MB for each processor type.
- **Pace.** `Pacer` leaves a fifth of the time idle, looks less finely when one picture takes over 700 ms, when the phone is warm or
  saves power, looks once a second when it is hot and stops when it is too hot. The road network always sees 320 px; only the detector
  input shrinks, from 416 to 320 px. That smaller size was not evaluated for accuracy.
- **Foreground service.** It shows that the camera is in use and lets monitoring go on behind a navigation app when the user wants that.
  The default is to pause as soon as the app leaves the screen.
- **The engine enters the app as a jar.** As an ordinary project dependency its classes were missing from debug builds, see
  `app/build.gradle.kts`.
- **New analyser after every break.** Horizon, advice and tracks from before a break support nothing afterwards.
- **No Google Play services, no dependency-injection library.** `App.kt` creates the few shared objects.

## Port and parity

The calculation is the one in the SIGHTLINE backend, written again in Kotlin. `ParityTest` compares it with

- `engine/src/test/resources/golden.json`: stopping distances, margins, recommendations, risk texts and camera geometry exported from the
  original reference implementation, equal to one part in a million;
- 15 pictures of real roads (KITTI, a mountain road, fog at night) through the same two networks. Validity, reasons, risk, limiting
  factor and objects are identical; distances agree within 2 % and advice within 0.5 km/h. In practice nearly all are equal to the last
  digit.

The pictures are not in the repository because of their licences. The test is skipped without them. `tools/export-reference.mts` creates
them from the main project, reading it only, into `.local/reference`.

Left out on purpose: the depth network (no measurable gain in the main project, and slow) and the second close-up look of the full
analysis.

## Relation to the main project

Nothing here imports from the main project and nothing there knows about this folder. Copied into this folder: two network files, the
calibration file, the golden numbers, icon paths and colours.

The parts of the main project that were read for this port are the backend's `inference`, `vision`, `services` and `config` folders with
their tests, and the website's colours, icons and wording.

## Code graph

`graphify update .` inside this folder writes `graphify-out/graph.json`, `GRAPH_REPORT.md` and `graph.html` into this folder only. They are
local and not under version control. The graph of 11 December 2026 covers 76 files with 1107 nodes and was made after the last change to
the code. Its extractor could not read two files completely (`Risk.kt`, `Monitor.kt`), although both compile, so read those two directly.

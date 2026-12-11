# Graph Report - SIGHTLINE  (2026-12-11)

## Corpus Check
- 214 files · ~105,569 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 44 file(s) not represented in the graph (top: .css 37, (none) 2, .example 2)

## Summary
- 1732 nodes · 4646 edges · 85 communities (62 shown, 23 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 190 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `e2c0d01c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- LiveMonitor
- app.ts
- App.tsx
- experiments/conditions.py
- parity.test.ts
- numpy
- helpers.ts
- RiskAnalysis.tsx
- fetch_kitti_subset.py
- Camera
- format.ts
- LiveSession
- math
- VideoInspection.tsx
- Icon
- jobs.ts
- RiskMark.tsx
- analyses.ts
- analyzer.ts
- LiveMonitoring.tsx
- cv2
- networks.ts
- bench.ts
- worker.ts
- database.test.ts
- compilerOptions
- KNOWN_LIMITATIONS.md
- Store
- cv.ts
- models.py
- types/index.ts
- dependencies
- devDependencies
- frontend/package.json
- live.ts
- Pilot plan
- scripts
- backend/package.json
- report.ts
- compilerOptions
- Architecture
- processor.ts
- README.md
- build_brand.py
- SightlineLogo.tsx
- scripts
- styles.test.ts
- analyzer.ts
- Uncertainty model
- make_kitti_sample.py
- Idea submission
- config.py
- Experiments
- sw.js
- How the speed is calculated
- Test results
- Brand guidelines
- Product requirements
- Security threat model
- Deployment
- Contributing
- API
- Networks
- Test strategy
- Critical review
- @techstark/opencv-js
- socket.io-client@^4.8.4
- @types/node@^26.6.12
- RELEASE_READINESS.md
- TECHNICAL_DECISIONS.md
- LITERATURE_REVIEW.md
- NOVELTY_ASSESSMENT.md
- RELATED_WORK.md
- RESEARCH_GAP.md
- DEMO_SCRIPT.md
- EVALUATION_PLAN.md
- PITCH_DECK_OUTLINE.md
- TECHNICAL_SUMMARY.md

## God Nodes (most connected - your core abstractions)
1. `LiveMonitor` - 47 edges
2. `num()` - 41 edges
3. `LiveMonitoring()` - 38 edges
4. `Store` - 33 edges
5. `Camera` - 31 edges
6. `react` - 31 edges
7. `App()` - 27 edges
8. `createApp()` - 26 edges
9. `JobManager` - 25 edges
10. `Overview()` - 24 edges

## Surprising Connections (you probably didn't know these)
- `createApp()` --indirect_call--> `headers()`  [INFERRED]
  backend/src/app.ts → backend/src/middleware/security.ts
- `session()` --calls--> `now()`  [EXTRACTED]
  backend/tests/database.test.ts → backend/src/database/store.ts
- `camera()` --uses--> `Camera`  [INFERRED]
  experiments/common.py → experiments/reference/app/geometry/camera.py
- `reference()` --uses--> `Camera`  [INFERRED]
  experiments/common.py → experiments/reference/app/geometry/camera.py
- `main()` --uses--> `Provenance`  [INFERRED]
  experiments/conditions.py → experiments/reference/app/core/types.py

## Import Cycles
- None detected.

## Communities (85 total, 23 thin omitted)

### Community 0 - "LiveMonitor"
Cohesion: 0.05
Nodes (26): Context, System, SystemProvider(), CAMERA_PROBLEMS, IDLE, LiveEvent, LiveMonitor, LiveState (+18 more)

### Community 1 - "app.ts"
Cohesion: 0.08
Nodes (23): Env, EngineSettingsSchema, fields, SETTINGS_JSON_SCHEMA, Engine, Priority, reviveError(), ModelError (+15 more)

### Community 2 - "App.tsx"
Cohesion: 0.09
Nodes (27): App(), ROUTE_META, CookieBanner(), Footer(), Navbar(), useBackendStatus(), useDatabaseStatus(), currentDestination() (+19 more)

### Community 3 - "experiments/conditions.py"
Cohesion: 0.15
Nodes (5): fog(), main(), night(), rain(), ModelBundle

### Community 4 - "parity.test.ts"
Cohesion: 0.09
Nodes (36): DEFAULT_SETTINGS, Body, safetyController(), safetyInputs(), CalibrationData, Check, conformalQuantile(), DATA (+28 more)

### Community 5 - "numpy"
Cohesion: 0.11
Nodes (23): camera(), drive_id(), Frame, frames(), future_path(), reference(), Reference, Config (+15 more)

### Community 6 - "helpers.ts"
Cohesion: 0.15
Nodes (14): App, readEnv(), analyse(), Body, call(), clip, send(), settle() (+6 more)

### Community 7 - "RiskAnalysis.tsx"
Cohesion: 0.14
Nodes (28): Bars(), DistanceRuler(), EventLog(), nearest(), ALL, Annotations(), FrameView(), Layer (+20 more)

### Community 8 - "fetch_kitti_subset.py"
Cohesion: 0.11
Nodes (6): calib(), fetch(), HttpFile, main(), read_small(), velo_to_image_points()

### Community 9 - "Camera"
Cohesion: 0.10
Nodes (18): Camera, _edge_segments(), estimate_path(), _fit(), horizon_from_lines(), HorizonTracker, _lane_segments(), PathEstimate (+10 more)

### Community 10 - "format.ts"
Cohesion: 0.13
Nodes (29): FramePanel(), ANIMALS, LivePanel(), VEHICLES, VULNERABLE, WORST_FIRST, MODES, SpeedMode() (+21 more)

### Community 11 - "LiveSession"
Cohesion: 0.08
Nodes (17): about(), conditions(), EventEngine, Evidence, Finding, GROUPS, LEVELS, name() (+9 more)

### Community 12 - "math"
Cohesion: 0.06
Nodes (25): Provenance, Quantity, RiskState, finite(), kmh_to_ms(), ms_to_kmh(), classify(), recommend() (+17 more)

### Community 13 - "VideoInspection.tsx"
Cohesion: 0.16
Nodes (27): AnalysisPage(), Render, PageHeader(), RiskMark(), Empty(), Loading(), Pagination(), useAnalysis() (+19 more)

### Community 14 - "Icon"
Cohesion: 0.15
Nodes (15): ConfirmDialog(), Sheet(), useModal(), ExportLinks(), FORMATS, Icon(), IconName, PATHS (+7 more)

### Community 15 - "jobs.ts"
Cohesion: 0.06
Nodes (28): EngineSettings, ACTIVE, AnalysisRequest, AnalysisRow, DatabaseState, eventRow(), FrameRow, HistoryWriter (+20 more)

### Community 16 - "RiskMark.tsx"
Cohesion: 0.15
Nodes (13): EventList(), EventRow, FILLED, Level, LEVEL, LINE, Mark(), SeverityMark() (+5 more)

### Community 17 - "analyses.ts"
Cohesion: 0.12
Nodes (32): Action, analysesController(), Page, Request, Login, sessionController(), COOKIE, cookie() (+24 more)

### Community 18 - "analyzer.ts"
Cohesion: 0.14
Nodes (24): locate(), fitLine(), mean(), median(), radians(), round(), solve(), span() (+16 more)

### Community 19 - "LiveMonitoring.tsx"
Cohesion: 0.07
Nodes (62): Choose(), Configure(), NewAnalysis(), Notice(), NumberField(), Props, Sidebar(), Tabs() (+54 more)

### Community 20 - "cv2"
Cohesion: 0.12
Nodes (10): iterate(), looks_like_video(), probe(), shrink(), SpeedLog, VideoError, VideoInfo, assess() (+2 more)

### Community 21 - "networks.ts"
Cohesion: 0.17
Nodes (22): centred(), Contract, CONTRACTS, crop(), detectObjects(), Dim, estimateDepth(), floats() (+14 more)

### Community 22 - "bench.ts"
Cohesion: 0.04
Nodes (54): cpu, env, file, inference, jpegs, latency, memory, reply (+46 more)

### Community 23 - "worker.ts"
Cohesion: 0.05
Nodes (42): { MODEL_DIR }, withDepth, Pending, WorkerEngine, contractError(), ModelStore, Network, encodeVarint() (+34 more)

### Community 24 - "database.test.ts"
Cohesion: 0.11
Nodes (16): corridorLine(), marginNote(), affinity(), Box, groupOf(), mergeDuplicates(), overlap(), Track (+8 more)

### Community 25 - "compilerOptions"
Cohesion: 0.08
Nodes (24): compilerOptions, noEmit, rootDir, extends, include, compilerOptions, esModuleInterop, exactOptionalPropertyTypes (+16 more)

### Community 26 - "KNOWN_LIMITATIONS.md"
Cohesion: 0.13
Nodes (8): Implementation status, Data, Known limitations, Not tested, Limitations, Next actions, Handover, 11 December 2026, Project audit, December 2026

### Community 27 - "Store"
Cohesion: 0.06
Nodes (20): createApp(), instanceOf(), configProblem(), openTurso(), ResultSet, SetupError, SqlClient, SqlValue (+12 more)

### Community 28 - "cv.ts"
Cohesion: 0.15
Nodes (21): bytePercentile(), clip(), percentile(), assess(), Conditions, fogVisibility(), horizontalContrast(), laplacianVariance() (+13 more)

### Community 29 - "models.py"
Cohesion: 0.08
Nodes (13): DepthAnything, DepthModel, Detector, _letterbox(), _nms(), RoadModel, _session(), unsquash() (+5 more)

### Community 30 - "types/index.ts"
Cohesion: 0.15
Nodes (19): api, ApiError, CalcBody, call(), errorText(), StartBody, Analysis, EngineSettings (+11 more)

### Community 31 - "dependencies"
Cohesion: 0.11
Nodes (19): dependencies, dotenv@^18.0.10, express@^5.3.0, ffmpeg-static@^5.3.0, @libsql/client@^0.18.0, multer@^2.5.0, node-forge@^1.4.4, onnxruntime-node@^1.31.1 (+11 more)

### Community 32 - "devDependencies"
Cohesion: 0.12
Nodes (17): devDependencies, better-sqlite3@^11.10.0, tsx@^4.23.15, @types/better-sqlite3@^9.6.0, @types/express@^5.0.6, @types/multer@^2.3.0, @types/node-forge@^1.3.14, @types/pdfkit@^0.17.7 (+9 more)

### Community 33 - "frontend/package.json"
Cohesion: 0.06
Nodes (37): dependencies, @fontsource/overpass@^5.3.1, @fontsource/overpass-mono@^5.3.1, react@^19.3.1, react-dom@^19.3.1, react-router-dom@^7.18.7, socket.io-client@^4.8.4, devDependencies (+29 more)

### Community 34 - "live.ts"
Cohesion: 0.11
Nodes (20): DatabaseStatus, EngineState, ModelStatus, ProgressRow, LiveResult, mb(), SystemMonitor, SystemStatus (+12 more)

### Community 35 - "Pilot plan"
Cohesion: 0.15
Nodes (10): Recordings, Design, Measures, fixed before the start, Pilot plan, Steps, Stop, Hazards, Permitted use (+2 more)

### Community 36 - "scripts"
Cohesion: 0.12
Nodes (15): engines, node, license, name, private, scripts, build, dev (+7 more)

### Community 37 - "backend/package.json"
Cohesion: 0.15
Nodes (12): description, typescript@^7.0.2, engines, node, typescript, license, name, overrides (+4 more)

### Community 38 - "report.ts"
Cohesion: 0.21
Nodes (16): StoredEvent, frameFile(), COLUMNS, Content, content(), date(), esc(), latin() (+8 more)

### Community 39 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noUnusedLocals (+6 more)

### Community 40 - "Architecture"
Cohesion: 0.17
Nodes (9): Architecture, Architecture, Choices that shape the rest, Failure states, Parts, Data flow, From pixels to a speed, One live frame (+1 more)

### Community 41 - "processor.ts"
Cohesion: 0.20
Nodes (7): decode(), encode(), FrameProcessor, Analyzer, Perception, TemporalGuard, HorizonTracker

### Community 42 - "README.md"
Cohesion: 0.18
Nodes (9): Database, Develop and test, Documentation, Licence, Requirements, Set up, Troubleshooting, Use a phone as the camera (+1 more)

### Community 43 - "build_brand.py"
Cohesion: 0.32
Nodes (7): lockup(), main(), preview(), svg(), symbol(), symbol_paths(), wordmark()

### Community 44 - "SightlineLogo.tsx"
Cohesion: 0.38
Nodes (7): INNER, LOGO_WIDTH, OUTER, WORDMARK, logoClass(), LogoProps, SightlineSymbol()

### Community 45 - "scripts"
Cohesion: 0.20
Nodes (10): scripts, bench, build, cert, dev, models, samples, start (+2 more)

### Community 46 - "styles.test.ts"
Cohesion: 0.24
Nodes (7): ADJUST, base(), css, kebab(), pages, pageSheets, tsx

### Community 47 - "analyzer.ts"
Cohesion: 0.13
Nodes (15): Risk, TrackInfo, FrameResult, NO_SPEED, Provenance, Quantity, quantity(), real() (+7 more)

### Community 48 - "Uncertainty model"
Cohesion: 0.20
Nodes (7): From a picture to a distance, Margin, States, The assumption that failed, Uncertainty model, What the model covers, and what it does not, Why inverse distance

### Community 49 - "make_kitti_sample.py"
Cohesion: 0.39
Nodes (3): ffmpeg(), kitti(), main()

### Community 50 - "Idea submission"
Cohesion: 0.25
Nodes (7): First use, Idea, Idea submission, Problem, What exists, What we ask for, What we learned

### Community 52 - "Experiments"
Cohesion: 0.29
Nodes (7): Experiments, Is the speed useful?, Parts, Question, Repeat, Result: the claim failed, Speed on the development machine

### Community 61 - "How the speed is calculated"
Cohesion: 0.29
Nodes (7): Bends, How the speed is calculated, Over time, Recommendation, Risk, Stopping, Vehicle speed

### Community 62 - "Test results"
Cohesion: 0.29
Nodes (7): Accuracy, Automated, Browser, Live performance, Not tested, Samples, first 8 seconds, 16 frames each, Test results

### Community 63 - "Brand guidelines"
Cohesion: 0.33
Nodes (5): Brand guidelines, Colour, Logo, Type, Writing

### Community 64 - "Product requirements"
Cohesion: 0.33
Nodes (5): Not planned, Problem, Product requirements, Requirements, Users

### Community 65 - "Security threat model"
Cohesion: 0.33
Nodes (5): Privacy, Remaining risks, Security threat model, Threats and measures, What needs protection

### Community 66 - "Deployment"
Cohesion: 0.40
Nodes (4): Before a public server, Cost, Deployment, Laptop

### Community 67 - "Contributing"
Cohesion: 0.50
Nodes (3): Code, Contributing, Rules that protect users

### Community 68 - "API"
Cohesion: 0.50
Nodes (3): API, Live connection, REST

### Community 69 - "Networks"
Cohesion: 0.50
Nodes (3): Input and output, Limits, Networks

### Community 70 - "Test strategy"
Cohesion: 0.50
Nodes (3): Gaps, Rules, Test strategy

## Knowledge Gaps
- **23 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `LiveMonitor` connect `LiveMonitor` to `LiveMonitoring.tsx`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `LiveMonitoring()` (e.g. with `soundState()` and `watchSound()`) actually correct?**
  _`LiveMonitoring()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `LiveMonitor` be split into smaller, more focused modules?**
  _Cohesion score 0.05333333333333334 - nodes in this community are weakly interconnected._
- **Why does `Store` connect `Store` to `database.test.ts`, `app.ts`, `jobs.ts`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0821256038647343 - nodes in this community are weakly interconnected._
- **Why does `sharp` connect `dependencies` to `parity.test.ts`, `backend/package.json`, `helpers.ts`, `processor.ts`, `bench.ts`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.09082125603864734 - nodes in this community are weakly interconnected._
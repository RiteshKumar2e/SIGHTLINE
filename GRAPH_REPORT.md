# Graph Report - SIGHTLINE  (2026-12-11)

## Corpus Check
- 223 files · ~259,895 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 44 file(s) not represented in the graph (top: .css 37, (none) 2, .example 2)

## Summary
- 1844 nodes · 4801 edges · 90 communities (69 shown, 21 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 209 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9ebc1e1c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- LiveMonitor
- app.ts
- App.tsx
- pipeline.py
- parity.test.ts
- numpy
- helpers.ts
- RiskAnalysis.tsx
- fetch_kitti_subset.py
- Camera
- format.ts
- LiveSession
- engine.py
- VideoInspection.tsx
- Icon
- jobs.ts
- RiskMark.tsx
- analyses.ts
- analyzer.ts
- LiveMonitoring.tsx
- cv2
- networks.ts
- live.ts
- worker.ts
- database.test.ts
- compilerOptions
- Test results
- Store
- cv.ts
- models.py
- types/index.ts
- dependencies
- devDependencies
- frontend/package.json
- app.ts
- Pilot plan
- scripts
- engines
- report.ts
- compilerOptions
- Architecture
- LocalEngine
- README.md
- build_brand.py
- SightlineLogo.tsx
- scripts
- styles.test.ts
- Communities (85 total, 23 thin omitted)
- Uncertainty model
- make_kitti_sample.py
- Idea submission
- config.py
- Experiments
- sw.js
- How the speed is calculated
- safety.ts
- Brand guidelines
- Product requirements
- Security threat model
- Deployment
- Contributing
- API
- Networks
- Test strategy
- Critical review
- events.ts
- make-cert.ts
- detection.py
- RELEASE_READINESS.md
- TECHNICAL_DECISIONS.md
- LITERATURE_REVIEW.md
- fetch-samples.ts
- RELATED_WORK.md
- RESEARCH_GAP.md
- DEMO_SCRIPT.md
- EVALUATION_PLAN.md
- PITCH_DECK_OUTLINE.md
- TECHNICAL_SUMMARY.md
- phone.mjs
- Graph Report - SIGHTLINE  (2026-12-11)
- EXPERIMENTS.md
- CODE_GRAPH.md
- PROJECT_AUDIT.md

## God Nodes (most connected - your core abstractions)
1. `Communities (85 total, 23 thin omitted)` - 63 edges
2. `LiveMonitor` - 49 edges
3. `num()` - 41 edges
4. `LiveMonitoring()` - 40 edges
5. `Store` - 35 edges
6. `Camera` - 31 edges
7. `react` - 31 edges
8. `createApp()` - 28 edges
9. `App()` - 27 edges
10. `JobManager` - 26 edges

## Surprising Connections (you probably didn't know these)
- `God Nodes (most connected - your core abstractions)` --references--> `createApp()`  [INFERRED]
  GRAPH_REPORT.md → backend/src/app.ts
- `Surprising Connections (you probably didn't know these)` --references--> `createApp()`  [INFERRED]
  GRAPH_REPORT.md → backend/src/app.ts
- `God Nodes (most connected - your core abstractions)` --references--> `Store`  [INFERRED]
  GRAPH_REPORT.md → backend/src/database/store.ts
- `Suggested Questions` --references--> `Store`  [INFERRED]
  GRAPH_REPORT.md → backend/src/database/store.ts
- `Surprising Connections (you probably didn't know these)` --references--> `headers()`  [INFERRED]
  GRAPH_REPORT.md → backend/src/middleware/security.ts

## Import Cycles
- None detected.

## Communities (90 total, 21 thin omitted)

### Community 0 - "LiveMonitor"
Cohesion: 0.05
Nodes (24): System, CAMERA_PROBLEMS, IDLE, LiveEvent, LiveMonitor, LiveState, Phase, Problem (+16 more)

### Community 1 - "app.ts"
Cohesion: 0.09
Nodes (25): Pending, Priority, reviveError(), ModelError, decode(), FrameJob, FrameOutcome, FrameSource (+17 more)

### Community 2 - "App.tsx"
Cohesion: 0.12
Nodes (18): App(), ROUTE_META, CookieBanner(), Footer(), SightlineLogo(), About(), Part(), REFERENCES (+10 more)

### Community 3 - "pipeline.py"
Cohesion: 0.09
Nodes (15): fog(), main(), night(), rain(), Provenance, Quantity, RiskState, finite() (+7 more)

### Community 4 - "parity.test.ts"
Cohesion: 0.08
Nodes (33): Analyzer, CalibrationData, Check, conformalQuantile(), DATA, Detail, Margins, NO_MARGIN (+25 more)

### Community 5 - "numpy"
Cohesion: 0.12
Nodes (22): camera(), drive_id(), Frame, frames(), future_path(), reference(), Reference, Config (+14 more)

### Community 6 - "helpers.ts"
Cohesion: 0.07
Nodes (27): App, readEnv(), configProblem(), openTurso(), ResultSet, SetupError, SqlValue, Statement (+19 more)

### Community 7 - "RiskAnalysis.tsx"
Cohesion: 0.14
Nodes (32): Bars(), DistanceRuler(), EventLog(), nearest(), FramePanel(), FrameView(), PlanView(), QuantityReading() (+24 more)

### Community 8 - "fetch_kitti_subset.py"
Cohesion: 0.09
Nodes (6): calib(), fetch(), HttpFile, main(), read_small(), velo_to_image_points()

### Community 9 - "Camera"
Cohesion: 0.11
Nodes (18): Camera, _edge_segments(), estimate_path(), _fit(), horizon_from_lines(), HorizonTracker, _lane_segments(), PathEstimate (+10 more)

### Community 10 - "format.ts"
Cohesion: 0.12
Nodes (29): ANIMALS, LivePanel(), VEHICLES, VULNERABLE, WORST_FIRST, Configure(), MODES, SpeedMode() (+21 more)

### Community 11 - "LiveSession"
Cohesion: 0.14
Nodes (5): LiveOutput, LiveSession, Rate, sleep(), Running

### Community 12 - "engine.py"
Cohesion: 0.11
Nodes (14): speed_mu(), recommend(), SafetyInputs, SafetyResult, stopping_at(), FrictionScenario, resolve(), effective_decel() (+6 more)

### Community 13 - "VideoInspection.tsx"
Cohesion: 0.12
Nodes (39): AnalysisPage(), Render, Navbar(), useBackendStatus(), useDatabaseStatus(), Choose(), NewAnalysis(), Notice() (+31 more)

### Community 14 - "Icon"
Cohesion: 0.13
Nodes (17): ConfirmDialog(), Sheet(), useModal(), ExportLinks(), FORMATS, Icon(), IconName, PATHS (+9 more)

### Community 15 - "jobs.ts"
Cohesion: 0.09
Nodes (25): ACTIVE, AnalysisRequest, AnalysisRow, DatabaseError, DatabaseState, eventRow(), FrameRow, HistoryWriter (+17 more)

### Community 16 - "RiskMark.tsx"
Cohesion: 0.17
Nodes (12): EventList(), EventRow, FILLED, Level, LEVEL, LINE, Mark(), SeverityMark() (+4 more)

### Community 17 - "analyses.ts"
Cohesion: 0.16
Nodes (25): FrameForm, mediaController(), Reading, safetyController(), Login, sessionController(), COOKIE, cookie() (+17 more)

### Community 18 - "analyzer.ts"
Cohesion: 0.13
Nodes (30): corridorLine(), locate(), fitLine(), G, mean(), radians(), round(), solve() (+22 more)

### Community 19 - "LiveMonitoring.tsx"
Cohesion: 0.08
Nodes (52): Tabs(), useToast(), PHONE, useMedia(), Events(), LiveMonitoring(), MODE_HELP, processing() (+44 more)

### Community 20 - "cv2"
Cohesion: 0.08
Nodes (12): iterate(), looks_like_video(), probe(), shrink(), SpeedLog, VideoError, VideoInfo, conformal_quantile() (+4 more)

### Community 21 - "networks.ts"
Cohesion: 0.17
Nodes (22): centred(), Contract, CONTRACTS, crop(), detectObjects(), Dim, estimateDepth(), floats() (+14 more)

### Community 22 - "live.ts"
Cohesion: 0.06
Nodes (36): cpu, env, file, inference, jpegs, latency, memory, reply (+28 more)

### Community 23 - "worker.ts"
Cohesion: 0.06
Nodes (41): { MODEL_DIR }, withDepth, loadEnv(), WorkerEngine, contractError(), ModelStatus, ModelStore, Network (+33 more)

### Community 24 - "database.test.ts"
Cohesion: 0.13
Nodes (15): marginNote(), Perception, safetyInputs(), affinity(), Box, groupOf(), mergeDuplicates(), overlap() (+7 more)

### Community 25 - "compilerOptions"
Cohesion: 0.08
Nodes (24): compilerOptions, noEmit, rootDir, extends, include, compilerOptions, esModuleInterop, exactOptionalPropertyTypes (+16 more)

### Community 26 - "Test results"
Cohesion: 0.14
Nodes (10): Implementation status, Next actions, Handover, 11 December 2026, Accuracy, Automated, Browser, Live performance, Not tested (+2 more)

### Community 27 - "Store"
Cohesion: 0.07
Nodes (11): SqlClient, migrate(), Migration, MIGRATIONS, explain(), limited(), now(), rows() (+3 more)

### Community 28 - "cv.ts"
Cohesion: 0.12
Nodes (23): bytePercentile(), clip(), median(), percentile(), assess(), Conditions, fogVisibility(), horizontalContrast() (+15 more)

### Community 29 - "models.py"
Cohesion: 0.07
Nodes (14): DepthAnything, DepthModel, Detector, _letterbox(), ModelBundle, _nms(), RoadModel, _session() (+6 more)

### Community 30 - "types/index.ts"
Cohesion: 0.11
Nodes (24): ALL, Annotations(), Layer, LAYERS, points(), View, ApiError, CalcBody (+16 more)

### Community 31 - "dependencies"
Cohesion: 0.11
Nodes (18): dependencies, dotenv@^18.0.10, express@^5.3.0, @libsql/client@^0.18.0, multer@^2.5.0, onnxruntime-node@^1.31.1, pdfkit@^0.21.0, sharp@^0.35.6 (+10 more)

### Community 32 - "devDependencies"
Cohesion: 0.09
Nodes (29): description, devDependencies, better-sqlite3@^11.10.0, socket.io-client@^4.8.4, tsx@^4.23.15, @types/better-sqlite3@^9.6.0, @types/express@^5.0.6, @types/multer@^2.3.0 (+21 more)

### Community 33 - "frontend/package.json"
Cohesion: 0.06
Nodes (37): dependencies, @fontsource/overpass@^5.3.1, @fontsource/overpass-mono@^5.3.1, react@^19.3.1, react-dom@^19.3.1, react-router-dom@^7.18.7, socket.io-client@^4.8.4, devDependencies (+29 more)

### Community 34 - "app.ts"
Cohesion: 0.09
Nodes (23): createApp(), instanceOf(), Env, DatabaseStatus, Engine, EngineState, defaultThreads(), errorHandler() (+15 more)

### Community 35 - "Pilot plan"
Cohesion: 0.12
Nodes (13): Considered, Recordings, Design of stage 4, Measures, fixed before the start, Pilot plan, Roles, Stages, Steps (+5 more)

### Community 36 - "scripts"
Cohesion: 0.12
Nodes (15): engines, node, license, name, private, scripts, build, dev (+7 more)

### Community 37 - "engines"
Cohesion: 0.33
Nodes (4): engines, node, overrides, ws

### Community 38 - "report.ts"
Cohesion: 0.16
Nodes (23): Action, analysesController(), Page, Request, StoredEvent, frameFile(), isActive(), COLUMNS (+15 more)

### Community 39 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noUnusedLocals (+6 more)

### Community 40 - "Architecture"
Cohesion: 0.17
Nodes (9): Architecture, Architecture, Choices that shape the rest, Failure states, Parts, Data flow, From pixels to a speed, One live frame (+1 more)

### Community 41 - "LocalEngine"
Cohesion: 0.27
Nodes (3): encode(), FrameProcessor, LocalEngine

### Community 42 - "README.md"
Cohesion: 0.12
Nodes (13): Database, Develop and test, Documentation, First analysis, Licence, Requirements, Set up, The problem (+5 more)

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

### Community 47 - "Communities (85 total, 23 thin omitted)"
Cohesion: 0.03
Nodes (63): Communities (85 total, 23 thin omitted), Community 0 - "LiveMonitor", Community 10 - "format.ts", Community 11 - "LiveSession", Community 12 - "math", Community 13 - "VideoInspection.tsx", Community 14 - "Icon", Community 15 - "jobs.ts" (+55 more)

### Community 48 - "Uncertainty model"
Cohesion: 0.33
Nodes (6): Margin, States, The assumption that failed, Uncertainty model, What the model covers, and what it does not, Why inverse distance

### Community 49 - "make_kitti_sample.py"
Cohesion: 0.39
Nodes (3): ffmpeg(), kitti(), main()

### Community 50 - "Idea submission"
Cohesion: 0.25
Nodes (7): First use, Idea, Idea submission, Problem, What exists, What we ask for, What we learned

### Community 52 - "Experiments"
Cohesion: 0.22
Nodes (9): Experiments, Is the speed useful?, Objects, Parts, Question, Repeat, Result: the claim failed, Road area and weather (+1 more)

### Community 61 - "How the speed is calculated"
Cohesion: 0.15
Nodes (10): Capabilities, From a picture to a distance, Bends, How the speed is calculated, Over time, Recommendation, Risk, Stopping (+2 more)

### Community 62 - "safety.ts"
Cohesion: 0.18
Nodes (10): flag, ROOT, schema, DEFAULT_SETTINGS, EngineSettings, EngineSettingsSchema, fields, SETTINGS_JSON_SCHEMA (+2 more)

### Community 63 - "Brand guidelines"
Cohesion: 0.17
Nodes (10): Brand guidelines, Colour, How it was chosen, Logo, Type, Writing, Design, States (+2 more)

### Community 64 - "Product requirements"
Cohesion: 0.33
Nodes (5): Not planned, Problem, Product requirements, Requirements, Users

### Community 65 - "Security threat model"
Cohesion: 0.33
Nodes (5): Privacy, Remaining risks, Security threat model, Threats and measures, What needs protection

### Community 66 - "Deployment"
Cohesion: 0.33
Nodes (5): Before a public server, Cost, Deployment, Laptop, Scaling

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

### Community 72 - "events.ts"
Cohesion: 0.16
Nodes (12): about(), conditions(), EventEngine, Evidence, Finding, GROUPS, LEVELS, name() (+4 more)

### Community 73 - "make-cert.ts"
Cohesion: 0.18
Nodes (10): node-forge@^1.4.4, addresses, certificate(), commonName(), current, leaf, names, newKeys (+2 more)

### Community 74 - "detection.py"
Cohesion: 0.27
Nodes (5): iou(), labels(), main(), projection(), score()

### Community 78 - "fetch-samples.ts"
Cohesion: 0.24
Nodes (7): ffmpeg-static@^5.3.0, addressOf(), AGENT, CLIPS, download(), sizeOf(), ffmpeg-static

### Community 85 - "phone.mjs"
Cohesion: 0.22
Nodes (5): both, backend, cert, env, server

### Community 86 - "Graph Report - SIGHTLINE  (2026-12-11)"
Cohesion: 0.22
Nodes (8): Community Hubs (Navigation), Corpus Check, God Nodes (most connected - your core abstractions), Graph Freshness, Graph Report - SIGHTLINE  (2026-12-11), Import Cycles, Knowledge Gaps, Summary

### Community 87 - "EXPERIMENTS.md"
Cohesion: 0.29
Nodes (4): Data, Known limitations, Not tested, Limitations

## Knowledge Gaps
- **21 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Surprising Connections (you probably didn't know these)` connect `numpy` to `app.ts`, `Graph Report - SIGHTLINE  (2026-12-11)`, `helpers.ts`?**
  _High betweenness centrality (0.235) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `LiveMonitor` (e.g. with `God Nodes (most connected - your core abstractions)` and `Suggested Questions`) actually correct?**
  _`LiveMonitor` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `LiveMonitor` be split into smaller, more focused modules?**
  _Cohesion score 0.05403348554033485 - nodes in this community are weakly interconnected._
- **Why does `createApp()` connect `app.ts` to `app.ts`, `numpy`, `helpers.ts`, `analyses.ts`, `Graph Report - SIGHTLINE  (2026-12-11)`, `Store`?**
  _High betweenness centrality (0.161) - this node is a cross-community bridge._
- **Are the 4 inferred relationships involving `LiveMonitoring()` (e.g. with `soundState()` and `watchSound()`) actually correct?**
  _`LiveMonitoring()` has 4 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08826945412311266 - nodes in this community are weakly interconnected._
- **Why does `God Nodes (most connected - your core abstractions)` connect `Graph Report - SIGHTLINE  (2026-12-11)` to `LiveMonitor`, `app.ts`, `VideoInspection.tsx`, `LiveMonitoring.tsx`, `Store`?**
  _High betweenness centrality (0.153) - this node is a cross-community bridge._
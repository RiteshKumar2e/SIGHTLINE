# Graph Report - SIGHTLINE  (2026-12-11)

## Corpus Check
- 225 files · ~270,941 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 47 file(s) not represented in the graph (top: .css 40, (none) 2, .example 2)

## Summary
- 1869 nodes · 4864 edges · 91 communities (66 shown, 25 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 207 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `977e11c0`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- LiveMonitor
- app.ts
- App.tsx
- Analyzer
- parity.test.ts
- numpy
- helpers.ts
- format.ts
- fetch_kitti_subset.py
- Camera
- Overview.tsx
- LiveSession
- pipeline.py
- VideoInspection.tsx
- Timeline.tsx
- jobs.ts
- live.ts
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
- dependencies
- Pilot plan
- scripts
- backend/package.json
- app.ts
- compilerOptions
- Architecture
- processor.ts
- README.md
- build_brand.py
- SightlineLogo.tsx
- scripts
- styles.test.ts
- Communities (85 total, 23 thin omitted)
- Uncertainty model
- main.tsx
- Idea submission
- pathlib
- Experiments
- sw.js
- How the speed is calculated
- FrameView.tsx
- Brand guidelines
- Product requirements
- Security threat model
- Deployment
- Contributing
- API
- Networks
- Test strategy
- Critical review
- vite.config.ts
- scripts
- experiments/conditions.py
- RELEASE_READINESS.md
- TECHNICAL_DECISIONS.md
- LITERATURE_REVIEW.md
- @libsql/client@^0.18.0
- RELATED_WORK.md
- RESEARCH_GAP.md
- DEMO_SCRIPT.md
- EVALUATION_PLAN.md
- PITCH_DECK_OUTLINE.md
- TECHNICAL_SUMMARY.md
- @types/better-sqlite3@^9.6.0
- Graph Report - SIGHTLINE  (2026-12-11)
- EXPERIMENTS.md
- CODE_GRAPH.md
- PROJECT_AUDIT.md
- typescript@^7.0.2

## God Nodes (most connected - your core abstractions)
1. `Communities (90 total, 21 thin omitted)` - 70 edges
2. `LiveMonitor` - 49 edges
3. `LiveMonitoring()` - 41 edges
4. `num()` - 41 edges
5. `Store` - 36 edges
6. `react` - 34 edges
7. `Camera` - 31 edges
8. `createApp()` - 29 edges
9. `App()` - 27 edges
10. `Overview()` - 26 edges

## Surprising Connections (you probably didn't know these)
- `God Nodes (most connected - your core abstractions)` --references--> `LiveMonitoring()`  [INFERRED]
  GRAPH_REPORT.md → frontend/src/pages/LiveMonitoring.tsx
- `God Nodes (most connected - your core abstractions)` --references--> `LiveMonitor`  [INFERRED]
  GRAPH_REPORT.md → frontend/src/services/liveMonitor.ts
- `Suggested Questions` --references--> `LiveMonitor`  [INFERRED]
  GRAPH_REPORT.md → frontend/src/services/liveMonitor.ts
- `God Nodes (most connected - your core abstractions)` --references--> `createApp()`  [INFERRED]
  GRAPH_REPORT.md → backend/src/app.ts
- `God Nodes (most connected - your core abstractions)` --references--> `Store`  [INFERRED]
  GRAPH_REPORT.md → backend/src/database/store.ts

## Import Cycles
- None detected.

## Communities (91 total, 25 thin omitted)

### Community 0 - "LiveMonitor"
Cohesion: 0.06
Nodes (15): CameraCheck(), CAMERA_PROBLEMS, cameraProblem(), IDLE, LiveEvent, LiveMonitor, LiveState, Phase (+7 more)

### Community 1 - "app.ts"
Cohesion: 0.07
Nodes (27): EngineSettingsSchema, fields, DatabaseStatus, Engine, EngineState, Priority, reviveError(), ModelError (+19 more)

### Community 2 - "App.tsx"
Cohesion: 0.07
Nodes (35): App(), ROUTE_META, CookieBanner(), Sheet(), useModal(), Footer(), Icon(), IconName (+27 more)

### Community 3 - "Analyzer"
Cohesion: 0.15
Nodes (3): HorizonTracker, ModelBundle, Analyzer

### Community 4 - "parity.test.ts"
Cohesion: 0.08
Nodes (38): DEFAULT_SETTINGS, SETTINGS_JSON_SCHEMA, Body, safetyController(), safetyInputs(), CalibrationData, Check, conformalQuantile() (+30 more)

### Community 5 - "numpy"
Cohesion: 0.11
Nodes (23): camera(), drive_id(), Frame, frames(), future_path(), reference(), Reference, Config (+15 more)

### Community 6 - "helpers.ts"
Cohesion: 0.06
Nodes (25): App, readEnv(), ResultSet, Statement, FrameProcessor, Quantity, analyse(), Body (+17 more)

### Community 7 - "format.ts"
Cohesion: 0.08
Nodes (57): Bars(), EventList(), EventRow, EventLog(), nearest(), FramePanel(), FrameView(), ANIMALS (+49 more)

### Community 8 - "fetch_kitti_subset.py"
Cohesion: 0.09
Nodes (6): calib(), fetch(), HttpFile, main(), read_small(), velo_to_image_points()

### Community 9 - "Camera"
Cohesion: 0.12
Nodes (17): Camera, _edge_segments(), estimate_path(), _fit(), horizon_from_lines(), _lane_segments(), PathEstimate, Detection (+9 more)

### Community 10 - "Overview.tsx"
Cohesion: 0.24
Nodes (15): Navbar(), useBackendStatus(), useDatabaseStatus(), useMonitoringStatus(), Status(), StatusKind, useCameras(), useSystem() (+7 more)

### Community 11 - "LiveSession"
Cohesion: 0.07
Nodes (17): about(), conditions(), EventEngine, Evidence, Finding, GROUPS, LEVELS, name() (+9 more)

### Community 12 - "pipeline.py"
Cohesion: 0.06
Nodes (24): Provenance, Quantity, RiskState, finite(), kmh_to_ms(), ms_to_kmh(), classify(), recommend() (+16 more)

### Community 13 - "VideoInspection.tsx"
Cohesion: 0.16
Nodes (27): AnalysisPage(), Render, ConfirmDialog(), ExportLinks(), FORMATS, PageHeader(), Empty(), Loading() (+19 more)

### Community 14 - "Timeline.tsx"
Cohesion: 0.32
Nodes (10): DistanceRuler(), PlanView(), StoppingCurve(), RISK_FILL, SHOW, Timeline(), useWidth(), Frame (+2 more)

### Community 15 - "jobs.ts"
Cohesion: 0.06
Nodes (30): EngineSettings, ACTIVE, AnalysisRequest, AnalysisRow, DatabaseError, DatabaseState, eventRow(), FrameRow (+22 more)

### Community 16 - "live.ts"
Cohesion: 0.15
Nodes (14): ProgressRow, LiveResult, Ack, Client, ClientEvents, LiveServer, Meta, Reply (+6 more)

### Community 17 - "analyses.ts"
Cohesion: 0.11
Nodes (37): Action, analysesController(), Page, Request, FrameForm, mediaController(), Reading, Login (+29 more)

### Community 18 - "analyzer.ts"
Cohesion: 0.12
Nodes (29): corridorLine(), locate(), fitLine(), G, mean(), radians(), round(), solve() (+21 more)

### Community 19 - "LiveMonitoring.tsx"
Cohesion: 0.07
Nodes (65): Choose(), Configure(), NewAnalysis(), Notice(), NumberField(), Props, Panel(), Source() (+57 more)

### Community 20 - "cv2"
Cohesion: 0.12
Nodes (10): iterate(), looks_like_video(), probe(), shrink(), SpeedLog, VideoError, VideoInfo, assess() (+2 more)

### Community 21 - "networks.ts"
Cohesion: 0.15
Nodes (23): centred(), Contract, CONTRACTS, crop(), detectObjects(), Dim, estimateDepth(), floats() (+15 more)

### Community 22 - "live.ts"
Cohesion: 0.07
Nodes (24): cpu, env, file, inference, jpegs, latency, memory, reply (+16 more)

### Community 23 - "worker.ts"
Cohesion: 0.05
Nodes (41): { MODEL_DIR }, withDepth, Pending, WorkerEngine, contractError(), ModelStore, encodeVarint(), Field (+33 more)

### Community 24 - "database.test.ts"
Cohesion: 0.15
Nodes (14): marginNote(), Perception, affinity(), Box, groupOf(), mergeDuplicates(), overlap(), Track (+6 more)

### Community 25 - "compilerOptions"
Cohesion: 0.08
Nodes (24): compilerOptions, noEmit, rootDir, extends, include, compilerOptions, esModuleInterop, exactOptionalPropertyTypes (+16 more)

### Community 26 - "Test results"
Cohesion: 0.14
Nodes (10): Implementation status, Next actions, Handover, 11 December 2026, Accuracy, Automated, Browser, Live performance, Not tested (+2 more)

### Community 27 - "Store"
Cohesion: 0.09
Nodes (14): createApp(), instanceOf(), SqlClient, migrate(), Migration, MIGRATIONS, explain(), limited() (+6 more)

### Community 28 - "cv.ts"
Cohesion: 0.12
Nodes (24): bytePercentile(), clip(), median(), percentile(), assess(), Conditions, fogVisibility(), horizontalContrast() (+16 more)

### Community 29 - "models.py"
Cohesion: 0.09
Nodes (13): DepthAnything, DepthModel, Detector, _letterbox(), _nms(), RoadModel, _session(), unsquash() (+5 more)

### Community 30 - "types/index.ts"
Cohesion: 0.09
Nodes (29): MODES, Context, System, SystemProvider(), ApiError, CalcBody, call(), errorText() (+21 more)

### Community 31 - "dependencies"
Cohesion: 0.11
Nodes (19): dependencies, dotenv@^18.0.10, express@^5.3.0, ffmpeg-static@^5.3.0, multer@^2.5.0, node-forge@^1.4.4, onnxruntime-node@^1.31.1, pdfkit@^0.21.0 (+11 more)

### Community 32 - "devDependencies"
Cohesion: 0.12
Nodes (17): devDependencies, better-sqlite3@^11.10.0, socket.io-client@^4.8.4, tsx@^4.23.15, @types/express@^5.0.6, @types/multer@^2.3.0, @types/node@^26.6.12, @types/pdfkit@^0.17.7 (+9 more)

### Community 33 - "frontend/package.json"
Cohesion: 0.14
Nodes (17): devDependencies, @types/node@^26.6.12, @types/react@^19.3.3, @types/react-dom@^19.3.0, typescript@^7.0.2, vitest@^5.1.2, @types/node, typescript (+9 more)

### Community 34 - "dependencies"
Cohesion: 0.22
Nodes (9): dependencies, @fontsource/overpass@^5.3.1, @fontsource/overpass-mono@^5.3.1, react@^19.3.1, react-router-dom@^7.18.7, socket.io-client@^4.8.4, socket.io-client, @fontsource/overpass (+1 more)

### Community 35 - "Pilot plan"
Cohesion: 0.12
Nodes (13): Considered, Recordings, Design of stage 4, Measures, fixed before the start, Pilot plan, Roles, Stages, Steps (+5 more)

### Community 36 - "scripts"
Cohesion: 0.12
Nodes (15): engines, node, license, name, private, scripts, build, dev (+7 more)

### Community 37 - "backend/package.json"
Cohesion: 0.15
Nodes (12): description, @types/node-forge@^1.3.14, engines, node, license, name, overrides, ws (+4 more)

### Community 38 - "app.ts"
Cohesion: 0.06
Nodes (39): addressOf(), AGENT, CLIPS, download(), sizeOf(), addresses, certificate(), commonName() (+31 more)

### Community 39 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noUnusedLocals (+6 more)

### Community 40 - "Architecture"
Cohesion: 0.17
Nodes (9): Architecture, Architecture, Choices that shape the rest, Failure states, Parts, Data flow, From pixels to a speed, One live frame (+1 more)

### Community 41 - "processor.ts"
Cohesion: 0.18
Nodes (13): decode(), encode(), ImageError, MAX_SIDE, Analyzer, Risk, TrackInfo, NO_SPEED (+5 more)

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
Nodes (70): Communities (90 total, 21 thin omitted), Community 0 - "LiveMonitor", Community 10 - "format.ts", Community 11 - "LiveSession", Community 12 - "engine.py", Community 13 - "VideoInspection.tsx", Community 14 - "Icon", Community 15 - "jobs.ts" (+62 more)

### Community 48 - "Uncertainty model"
Cohesion: 0.33
Nodes (6): Margin, States, The assumption that failed, Uncertainty model, What the model covers, and what it does not, Why inverse distance

### Community 50 - "Idea submission"
Cohesion: 0.25
Nodes (7): First use, Idea, Idea submission, Problem, What exists, What we ask for, What we learned

### Community 52 - "Experiments"
Cohesion: 0.22
Nodes (9): Experiments, Is the speed useful?, Objects, Parts, Question, Repeat, Result: the claim failed, Road area and weather (+1 more)

### Community 61 - "How the speed is calculated"
Cohesion: 0.15
Nodes (10): Capabilities, From a picture to a distance, Bends, How the speed is calculated, Over time, Recommendation, Risk, Stopping (+2 more)

### Community 62 - "FrameView.tsx"
Cohesion: 0.29
Nodes (6): ALL, Annotations(), Layer, LAYERS, points(), View

### Community 63 - "Brand guidelines"
Cohesion: 0.15
Nodes (11): Brand guidelines, Colour, How it was chosen, Logo, Type, Writing, Design, Each page has its own shape (+3 more)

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

### Community 72 - "vite.config.ts"
Cohesion: 0.33
Nodes (4): vite@^8.4.2, @vitejs/plugin-react@^6.3.1, vite, @vitejs/plugin-react

### Community 73 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, preview, test

### Community 74 - "experiments/conditions.py"
Cohesion: 0.11
Nodes (12): fog(), main(), night(), rain(), iou(), labels(), main(), projection() (+4 more)

### Community 86 - "Graph Report - SIGHTLINE  (2026-12-11)"
Cohesion: 0.22
Nodes (8): Community Hubs (Navigation), Corpus Check, God Nodes (most connected - your core abstractions), Graph Freshness, Graph Report - SIGHTLINE  (2026-12-11), Import Cycles, Knowledge Gaps, Summary

### Community 87 - "EXPERIMENTS.md"
Cohesion: 0.29
Nodes (4): Data, Known limitations, Not tested, Limitations

## Knowledge Gaps
- **25 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `LiveMonitoring()` connect `LiveMonitoring.tsx` to `LiveMonitor`, `App.tsx`, `format.ts`, `Overview.tsx`, `VideoInspection.tsx`, `Graph Report - SIGHTLINE  (2026-12-11)`, `FrameView.tsx`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `LiveMonitor` (e.g. with `God Nodes (most connected - your core abstractions)` and `Suggested Questions`) actually correct?**
  _`LiveMonitor` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `LiveMonitor` be split into smaller, more focused modules?**
  _Cohesion score 0.061507936507936505 - nodes in this community are weakly interconnected._
- **Why does `God Nodes (most connected - your core abstractions)` connect `Graph Report - SIGHTLINE  (2026-12-11)` to `LiveMonitoring.tsx`, `LiveMonitor`, `Store`, `jobs.ts`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Are the 4 inferred relationships involving `LiveMonitoring()` (e.g. with `soundState()` and `watchSound()`) actually correct?**
  _`LiveMonitoring()` has 4 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06887755102040816 - nodes in this community are weakly interconnected._
- **Why does `LiveMonitor` connect `LiveMonitor` to `LiveMonitoring.tsx`, `Graph Report - SIGHTLINE  (2026-12-11)`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
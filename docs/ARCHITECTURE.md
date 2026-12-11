# Architecture

One Node.js process serves the interface, the API and the live connection. Networks run in a worker thread, so a slow
frame never blocks the server. History goes to Turso over HTTPS.

```mermaid
flowchart LR
  subgraph Device[Laptop or phone browser]
    cam[Camera] --> page[React interface]
    gps[Satellite speed] --> page
  end
  subgraph Server[Node.js server]
    rest[Express REST] --> jobs[Video jobs]
    io[Socket.IO] --> live[Live session]
    jobs --> engine[Engine]
    live --> engine
    engine --> worker[Worker thread: ONNX Runtime, CPU]
    worker --> safety[Safety engine]
    jobs --> writer[History writer]
    live --> writer
  end
  files[(Pictures and videos on disk)]
  turso[(Turso)]
  page -- JPEG frames --> io
  page --> rest
  jobs --> files
  writer --> turso
  rest --> turso
```

## Parts

| Folder | Responsibility |
|---|---|
| `backend/src/inference` | Loads and runs the networks in a worker, checks their checksums, restarts a worker that hangs or crashes |
| `backend/src/vision` | Camera geometry, clear distance, curvature, light and fog |
| `backend/src/services/safety` | Margins, stopping distance, recommendation, risk, behaviour over time. No input or output |
| `backend/src/services` | One frame end to end, tracking, events, live sessions, video jobs, reports |
| `backend/src/database` | Connection, migrations, store and the writer that waits for a lost connection |
| `backend/src/websocket`, `controllers`, `routes`, `middleware` | Interfaces to the outside |
| `frontend/src/services` | Connection, API and the live camera session |
| `frontend/src/pages`, `components`, `styles` | Interface. One stylesheet per page |

## Choices that shape the rest

- **Newest frame wins.** A live session holds one waiting frame. A newer one replaces it, so delay does not build up.
  The browser keeps at most two frames unanswered and sends smaller frames when results arrive late.
- **One analysis at a time.** Inference already uses the cores it is given. Live frames go before video frames.
- **History is separate from monitoring.** Results reach the browser first. Writing happens afterwards, in groups, and
  a lost database shows as a message, not as a stopped session.
- **The safety engine is pure.** The same functions serve live frames, video, the calculator and the tests.

## Failure states

```mermaid
stateDiagram-v2
  [*] --> VALID_ESTIMATE: all inputs present and checked
  VALID_ESTIMATE --> LOW_CONFIDENCE: camera not measured, fast networks, bend unchecked or view briefly lost
  LOW_CONFIDENCE --> VALID_ESTIMATE
  VALID_ESTIMATE --> INSUFFICIENT_DATA: no road verified
  LOW_CONFIDENCE --> INSUFFICIENT_DATA: three seconds without a verified road
  INSUFFICIENT_DATA --> LOW_CONFIDENCE: road verified again
  note right of INSUFFICIENT_DATA: No speed is given
```

| Failure | What the system does |
|---|---|
| Camera refused, busy or unplugged | Stops and names the cause |
| Connection lost | Clears the result, reconnects for a minute, then stops |
| A network is missing or damaged | No advice. Names the file and the command that repairs it |
| Worker crashes or is silent for 90 s | Restarts it. The frame fails and is counted |
| Turso away | Monitoring goes on. Results wait in memory, up to 3000 statements |
| Page in the background | Suspends, and says so when it returns |
| Result older than 2.5 s | Removed from the screen and shown as delayed |

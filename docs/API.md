# API

Base address `/api`. Bodies are JSON unless noted. Speeds are in km/h, distances in metres. A value that is not known is
`null`, never zero. Every answer carries `X-Request-Id`. Errors have the form `{ "detail": "..." }`.

When `SIGHTLINE_ACCESS_KEY` is set, everything except `session` and `health` needs the session cookie.

## REST

| Method and path | Purpose |
|---|---|
| `GET, POST, DELETE /session` | State, sign in with `{ "key" }`, sign out |
| `GET /health` | `status`, `inference`, `message`, `database` |
| `GET /system` | Processor, memory, queue, networks, database, time spreads |
| `GET /models` | Networks with version, checksum, size and licence |
| `GET, PUT /settings` | All settings. `saved: false` means they apply but are not stored yet |
| `POST /safe-speed` | Stopping distance and recommendation from typed values |
| `POST /risk` | Risk state for a speed and a distance |
| `POST /videos` | Multipart `file`, optional `speed_log` (CSV). Returns a `video_id` |
| `GET /samples`, `POST /samples/:key` | Installed recordings, and use of one as a video |
| `POST /frame` | Multipart `file`, optional `speed_kmh`. One picture, nothing is stored |
| `POST /sensor/speed` | `speed_kmh`, optional `accuracy_m`. For a vehicle interface |
| `GET /analyses?limit=`, `POST /analyses` | List, start |
| `GET, DELETE /analyses/:id` | Read, delete with its pictures |
| `POST /analyses/:id/cancel`, `/pause`, `/resume` | Control |
| `GET /analyses/:id/events` | Events with evidence |
| `GET /analyses/:id/frames?after=` | Measurements after a sequence number |
| `GET /analyses/:id/frames/:seq/image` | Analysed picture |
| `GET /analyses/:id/report.pdf`, `.html`, `.csv`, `.json` | Reports |

Start an analysis:

```json
{ "video_id": "...", "rate_hz": 2, "start_s": 0, "end_s": 8, "speed_source": "simulated", "simulated_speed_kmh": 40 }
```

`speed_source` is `none`, `simulated` or `log`. `rate_hz` is 0.2 to 15.

| Status | Meaning |
|---|---|
| 401 | Sign in |
| 403 | Unknown site or host |
| 404 | Not found |
| 409 | Not possible in the present state |
| 413, 415, 422 | Too large, wrong type, invalid value |
| 429 | Too many requests. See `Retry-After` |
| 503 | Database or inference not available |

## Live connection

Socket.IO on the same address. One live session at a time.

| Sent by the browser | Content |
|---|---|
| `live:start` | `client`, `source` (`device` or `recording`), `sample`, `max_hz`, `detail`, `record`, `history`, `speed_mode` (`none`, `manual`, `sensor`), `speed_kmh` |
| `live:frame` | `{ seq, captured_at }` and a JPEG of at most 4 MB. Acknowledged |
| `live:speed`, `live:sensor` | Typed speed, or `{ kmh, accuracy_m }` |
| `live:pause`, `live:resume`, `live:turned`, `live:stop` | Control. `live:stop` answers whether the session was saved |
| `analysis:watch`, `analysis:unwatch` | Progress of a video analysis |

| Sent by the server | Content |
|---|---|
| `live:result` | Frame, events, safe range, history state, timings |
| `live:events` | Events closed outside a frame |
| `live:problem`, `live:source`, `live:stopped` | State of the session |
| `analysis:update` | Progress |
| `system` | Same as `GET /system`, every two seconds |

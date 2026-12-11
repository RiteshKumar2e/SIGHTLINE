# Data flow

## One live frame

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Live session
  participant W as Inference worker
  participant D as Turso
  B->>S: live:frame (JPEG, sequence number, capture time)
  Note over S: keeps only the newest waiting frame
  S->>W: frame, settings, speed input
  W->>W: conditions, road, objects, geometry, safety engine
  W-->>S: result with sources, state and reasons
  S->>S: events, measured times
  S-->>B: live:result
  B->>B: draws on the frame with the same number
  S--)D: reading every 5 s, events, summary (grouped)
```

## From pixels to a speed

```mermaid
flowchart TD
  f[Frame] --> c[Light, fog, sharpness]
  f --> r[Road and lanes]
  f --> o[Objects]
  r --> g[Horizon and bend]
  g --> d[Clear distance: the nearest of road end, object, fog or headlight range]
  o --> d
  c --> d
  d --> q{Evidence good enough?}
  q -- no --> h[Hold for 3 s at most, then no number]
  q -- yes --> m[Shorten by the margin]
  m --> v[Speed that stops within it]
  g --> k[Speed for the bend]
  v --> n[Lowest of both and the posted limit]
  k --> n
  n --> t[Falls at once, rises slowly]
  t --> a[Advice, source, state]
  n --> x[Risk: vehicle speed against this frame's limits]
```

## Where data goes

| Data | Place | Until |
|---|---|---|
| Live camera frames | Server memory | Analysed, then discarded |
| Recorded pictures and their outlines | `data/runtime/analyses` on the server | The session is deleted |
| Uploaded videos | `data/runtime/videos` on the server | 24 hours, configurable |
| Session, readings, events, settings, network versions | Turso | The session is deleted |
| Position from the phone | Stays in the browser. Only speed and accuracy are sent | Not stored |
| Display choices, storage consent | Browser | Cleared by the user |
| Access key | `backend/.env`. The browser holds a signed cookie | 12 hours |

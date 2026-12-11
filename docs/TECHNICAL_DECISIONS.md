# Technical decisions

| Decision | Reason | Cost |
|---|---|---|
| Node.js for everything, Python only for research | One runtime to install and deploy | The method exists twice. `parity.test.ts` compares both |
| Published ONNX networks, no training | No Indian reference data, no graphics processor | Known gaps in classes |
| Inference in a worker thread | A slow frame must not block the server | Frames are copied |
| Only the newest frame waits | Old advice is worse than a skipped frame | Not every frame is analysed |
| JPEG over Socket.IO, not WebRTC | Simple, and each result belongs to one exact frame | More bandwidth |
| Turso through its HTTP client | Requested as the only database. No native module at run time | Needs internet for history |
| No local copy of the database | Two sources of truth would drift apart | Unsaved results are lost when the server stops during an outage |
| `better-sqlite3` only in tests | Same SQL without network or account | Differences to Turso stay untested until credentials exist |
| Own icons in one file | Package could not be installed here | Lucide was asked for. See NEXT_ACTIONS.md |
| One stylesheet per page, no UI library | Requested, small download | More own code |
| Margin chosen before the last test stays | The test remains meaningful | The product ships with a margin known to fail |
| Held advice ends after 3 s | A number without evidence is a claim | Gaps in the display |

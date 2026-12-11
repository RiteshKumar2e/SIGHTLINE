# Database

Turso is the only database. The server uses the HTTP entry point of `@libsql/client`, which cannot open a local file, so
there is no accidental fallback. Tables are defined in `backend/src/database/migrations.ts`. The tests run the same SQL
on an in-memory stand-in.

```mermaid
erDiagram
  videos ||--o{ sessions : "analysed in"
  sessions ||--o{ readings : has
  sessions ||--o{ events : has
  videos { text id PK
    text name
    text source
    text info
    text speed_log
    text created }
  sessions { text id PK
    text kind
    text instance
    text video_id FK
    text status
    real progress
    text request
    text summary
    text models }
  readings { text session_id PK
    int seq PK
    real time_s
    text state
    text risk
    real speed_kmh
    real advisory_kmh
    real credited_m
    text result }
  events { text session_id PK
    int id PK
    text severity
    text state
    real from_s
    real to_s
    text evidence }
  settings { text key PK
    text value }
  models { text key PK
    text sha256 PK
    text file
    text license }
```

- **Migrations** run at every start, in order, each in one transaction with its row in `schema_migrations`. A server
  refuses a database that is newer than itself.
- **Values** always travel as parameters, never inside the SQL text. Checks in the tables refuse unknown states,
  progress outside 0 to 1 and negative sequence numbers.
- **Unknown numbers** are `NULL`.
- **Indexes** cover the list of sessions by date, the unfinished sessions of one installation, and events by severity.
- **Shared use:** `instance` is a random name kept in the data folder. At a restart a server closes only its own
  unfinished sessions.
- **Volume:** a live session writes about one reading every 5 s. A video analysis writes one row per analysed frame.
  Outlines and pictures stay on disk.
- **Retention:** sessions stay until they are deleted on the Reports page, which removes readings, events and files. The
  speed log of an uploaded video is removed together with the video.
- **Outage:** reads answer 503 with a reason. Writes wait and are retried after 2 s, then at growing intervals up to a
  minute. A refused token is not retried. A live session that starts without the database is not saved later.

The local file `data/runtime/sightline.db` from versions before the move to Turso is no longer read. Nothing deletes it.

# Test strategy

| Level | What | Command |
|---|---|---|
| Types | Both parts in strict mode | `npm run build` |
| Safety engine | Against numbers of the independent Python version | `backend/tests/parity.test.ts` |
| Database | Migrations, rollback, outage, refused token, limits | `backend/tests/database.test.ts` |
| API and video | Real networks on a short recording, uploads, reports, sign-in | `backend/tests/api.test.ts` |
| Live | Socket.IO with real frames, one session, speed sources, failures | `backend/tests/live.test.ts` |
| Interface | State of the live session, sound, formats, style rules | `npm --prefix frontend test` |
| Browser | All pages in 11 sizes, live session, outage. Done by hand with a script, not part of `npm test` | See TEST_RESULTS.md |
| Endurance | Minutes of live monitoring with memory and processor load | See TEST_RESULTS.md |
| Accuracy | KITTI, scored once | See EXPERIMENTS.md |

## Rules

- Tests use a temporary database in memory. They never touch Turso, and never need a secret.
- A missing value must stay missing. Every path with a possible gap has a test for it.
- Style rules are tests: no gradients, no inline styles, classes named after their page.
- A failed accuracy result is recorded, not repaired by tuning on the same data.

## Gaps

Real phones, Firefox, Safari, screen readers with a person, an outage of the real Turso, hours of endurance, a moving vehicle.

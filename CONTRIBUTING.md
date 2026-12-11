# Contributing

1. Run `npm run setup`, then `npm test`. Both must pass before and after a change.
2. Keep a change to one purpose, and add a test that fails without it.

## Rules that protect users

- A missing value is `null` with a reason. It never becomes zero, and no default stands in for a measurement.
- Every number shown to a user carries its source: measured, estimated, assumed, entered, calculated.
- Weak evidence may lower a speed. It never raises one.
- Recorded or generated data is always labelled. It is never shown as a live result.
- Results of an evaluation are reported as they came out. The confirmation recordings have been used and must not be
  used to tune anything.

## Code

- TypeScript in strict mode on both sides. The server does not trust anything it receives: requests and socket messages
  go through a schema.
- `services/safety` has no dependency on images, the network or storage. Keep it that way, so it can be tested alone.
- A released database migration is never edited. Add a new one in `backend/src/database/migrations.ts`.
- Each page has its own stylesheet, and its classes start with the name of the page. `styles.test.ts` checks this.
- Never commit `.env`, recordings, databases or network files.

# Release readiness

| Check | Result | Evidence |
|---|---|---|
| Build and types | PASS | `npm run build` |
| Automated tests | PASS | 111 of 111 |
| Inference on the processor | PASS | Real networks in tests and browser |
| Live monitoring on a laptop | PASS | 8 minutes, 1355 frames |
| Live monitoring on a real phone | NOT TESTED | Emulated only |
| History in Turso | PASS | Analysed, restarted, read again, exported, deleted |
| Behaviour without a database | PASS | Browser check |
| Interface sizes and keyboard | PASS | TEST_RESULTS.md |
| Screen reader | NOT TESTED | |
| Secrets outside git | PASS | `backend/.env` ignored, no secret in tracked files |
| Production packages without known weaknesses | PASS for backend. Frontend after `npm install` | `npm audit` |
| Accuracy target | **FAIL** | 71.9 % of 90 % |
| Indian rural roads | NOT TESTED | No reference data |
| Use in traffic | **FAIL** | SAFETY_CASE.md |

**Ready for:** demonstration and research on a laptop. **Not ready for:** advice to drivers, public hosting.

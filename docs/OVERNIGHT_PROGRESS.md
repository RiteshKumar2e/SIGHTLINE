# Handover, 11 December 2026

1. **Implemented:** Turso as the only database, events stored by the server, object tracking, five data states, limits on
   held advice, checked satellite speed, request limits, watchdog for inference, diagnostics page, complete documentation.
2. **Works:** live monitoring, test footage, video analysis, calculator, risk, geometry, reports, settings. Video
   analysis and reports need a database.
3. **Tested:** [TEST_RESULTS.md](TEST_RESULTS.md).
4. **Build:** passes.
5. **Tests:** 106 of 106. The accuracy target failed: 71.9 % instead of 90 %.
6. **Files:** backend `database`, `services`, `middleware`, `websocket`. Frontend live page, overview, settings, reports,
   event list. New `docs`, `research`, `submission`, README, licence (MIT). Removed: `docs/PLAN.md` and the old event
   calculation in the browser.
7. **Interface:** neutral paper look kept. Details below the picture on the live page, cookie notice no longer covers
   the Start button on phones. All pages checked in 11 sizes.
8. **Camera and inference:** real networks on the processor, 2 to 3 frames a second. No real phone tried.
9. **Turso:** BLOCKED. Code is finished and checked with a stand-in, never against Turso.
10. **Blockers:** Turso address and token, `npm install`, Lucide package, real phone, Indian reference data.
11. **Commands:**

    ```powershell
    npm --prefix backend install
    npm --prefix frontend install
    # fill TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in backend/.env
    npm run build
    npm start
    ```

12. **Next:** [NEXT_ACTIONS.md](NEXT_ACTIONS.md).

Nothing was committed, pushed or deployed. The old file `data/runtime/sightline.db` was left untouched.

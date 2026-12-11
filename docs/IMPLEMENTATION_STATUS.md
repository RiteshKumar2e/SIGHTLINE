# Implementation status

IMPLEMENTED means that the code exists. VERIFIED means that it was also run and checked, see
[TEST_RESULTS.md](TEST_RESULTS.md).

| Part | Status |
|---|---|
| Nine pages, sign-in, privacy, terms | VERIFIED |
| Laptop camera | VERIFIED (webcam with an earlier version, simulated camera now) |
| Phone camera over HTTPS | PARTIALLY IMPLEMENTED. Works in emulation, no real phone tried |
| Road, lanes, objects, tracks, drawn on their frame | VERIFIED |
| Distance, bend, fog, night | VERIFIED as software. Accuracy target missed |
| Recommended speed, risk, states | VERIFIED against the independent version |
| Events, sound, cooldown | VERIFIED |
| Satellite speed | VERIFIED with simulated positions |
| Video analysis and reports in four formats | VERIFIED with the test database |
| Turso client, migrations, waiting writer | BLOCKED. Implemented, checked only with the test database |
| Speed from the vehicle (API) | IMPLEMENTED, no hardware adapter |
| Lucide icons | BLOCKED. Package cannot be installed here, own icons in use |
| Training on Indian roads | NOT STARTED |

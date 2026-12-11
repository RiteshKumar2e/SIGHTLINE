# Security threat model

Scope: one server on a laptop, used there or by a phone on the same network. It is not built for the open internet.

## What needs protection

Road pictures (they may show people and number plates), vehicle speed, the Turso token, the access key, and the
correctness of the advice.

## Threats and measures

| Threat | Measure | Where | Tested |
|---|---|---|---|
| Someone on the network opens the interface | Listens on this computer only. Any other address needs an access key, or the server does not start | `config/env.ts`, `middleware/auth.ts` | Yes |
| Guessing the key | Ten attempts a minute per address, comparison in constant time | `middleware/limits.ts` | Yes |
| Stolen session | HttpOnly, SameSite=Strict cookie, 12 hours, signed | `middleware/auth.ts` | Yes |
| Another website calls the API | Host and origin check for REST and Socket.IO | `middleware/security.ts` | Yes |
| Script injection | React escapes text, content security policy without foreign scripts | `middleware/security.ts` | Partly |
| Harmful upload | Content is checked, not the name. Size and length limits. Own file names, never the uploaded one | `services/video.ts` | Yes |
| Overload | Limits per address, one live session, one waiting frame, timeouts for inference and jobs | several | Yes |
| SQL injection | Every value is a parameter | `database/store.ts` | Yes |
| Leaked token | Only in `backend/.env`, ignored by git. Never sent to the browser, removed from messages | `database/client.ts` | Yes |
| Exchanged network file | SHA-256 checked before loading | `inference/registry.ts` | Yes |
| Details in error messages | Unknown errors give a general text and a request number | `middleware/errors.ts` | Yes |

## Privacy

- Pictures are analysed on the server in your network and are not sent to Turso.
- Live pictures are kept only when recording is switched on. Uploaded videos are deleted after 24 hours.
- Positions stay in the browser. Only speed and its accuracy reach the server.
- Turso stores measurements, events and settings. Its operator can technically read them.

## Remaining risks

- The certificate is self-signed. Users must accept a warning, and cannot easily tell it from an attack. Compare the
  address, or install the certificate on the phone.
- One shared key. There are no users, roles or revocation other than changing the key.
- Pictures and videos on disk are not encrypted. Use disk encryption.
- Faces and number plates are not blurred. Recording public roads needs a legal basis, in India under the Digital
  Personal Data Protection Act, 2023. Obtain advice before a pilot.
- The content security policy allows inline style attributes.
- The camera can be deceived with painted or printed patterns. Nothing defends against that.
- `npm audit`, December 2026: backend, none in production packages. Test tools have 3 reports (vitest 3). Frontend has
  3 through `ws`, which the browser bundle does not contain. An override is in `frontend/package.json`.

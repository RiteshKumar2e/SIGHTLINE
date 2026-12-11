# Deployment

SIGHTLINE runs on the laptop next to the camera. A cloud server would add delay and send road pictures over the
internet, so it is not recommended for live use. Nothing has been deployed.

## Laptop

```powershell
npm run setup
npm start                 # this computer
npm run start:phone       # phones on the same network, HTTPS and access key
```

Set `SIGHTLINE_LOG=json` when logs are collected. Check `GET /api/health`.

| Task | How |
|---|---|
| Update | `npm run setup`, then restart. Tables are migrated at the start |
| Backup | Turso for history. Pictures are in `data/runtime` |
| Remove everything | Delete the analyses in Reports, then the folder `data/runtime` and the Turso database |

## Cost

| Item | For the prototype | For a pilot with five laptops |
|---|---|---|
| Computer | Present | Present, or five used laptops |
| Software and networks | None | None. Check licences for commercial use in MODELS.md |
| Turso | Free plan | Probably the free plan. Live monitoring writes about 720 readings an hour, a video analysis one per analysed frame. Check current limits |
| Holder, charger, level | One set | Five sets |
| Reference distance | None | The largest item: a laser rangefinder at least, better a survey instrument |

Prices are left out because they were not checked.

## Scaling

One server handles one live camera and one video at a time, because inference fills the processor. More vehicles mean
more laptops, not a larger server. The networks and their derived copies take up about 160 MB of disk. Live monitoring stays within the local
network. Only history goes over the internet.

## Before a public server

Trusted certificate, accounts instead of one key, encrypted storage, blurred faces and plates, agreement on data
protection, monitoring. None of this exists.

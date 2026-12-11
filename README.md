<img src="brand/logo-light.svg" alt="SIGHTLINE" width="300">

SIGHTLINE estimates how much clear road a camera can see, allows for how wrong that estimate may be, and works out a
speed from which a vehicle could still stop. It is a research prototype for rural roads in India. It runs on a laptop
processor, with the camera of the laptop or of a phone on the same network.

**It is not a driver assistance product.** On recordings it had not seen, its safety margin held in 72 % of frames
where 90 % was intended ([docs/EXPERIMENTS.md](docs/EXPERIMENTS.md)). It has not been validated on Indian roads. Do
not use it to choose a speed while driving.

## The problem

A posted speed limit is the same at noon and in fog. On rural roads, bends, hills, vegetation and darkness often leave
less visible road than a vehicle needs to stop, even at a legal speed. SIGHTLINE compares the two.

## The research question

In which domain should the distance error of one camera be calibrated, so that a **speed** limit derived from it holds
on new roads? SIGHTLINE treats the error as a small tilt of the camera and takes a margin from measured errors. The
margin missed its target on unseen recordings. What is and is not new: [research/NOVELTY_ASSESSMENT.md](research/NOVELTY_ASSESSMENT.md).

```mermaid
flowchart LR
  cam[Camera or video] --> road[Road, lanes, objects]
  road --> dist[Clear distance and bend]
  dist --> margin[Margin for error]
  margin --> speed[Highest speed that can still stop]
  speed --> risk[Risk and warning]
  margin -. weak evidence .-> none[No number]
```

## What it does

- Live monitoring from a laptop or phone camera, with road, lanes, vehicle path and tracked objects drawn on the exact
  frame each result belongs to
- A recommended maximum speed with its reason, its source and what it is worth. When the evidence is too weak, it gives
  no number
- Analysis of recorded video, a calculator for typed values, risk and geometry views
- Events with a beginning and an end, short warning tones, and reports as PDF, web page, CSV and JSON
- History in a Turso database. Pictures never go there, and live monitoring works without it

## Requirements

Node.js 20.11 or newer, a current Chrome or Edge, about 1 GB of disk, and a free [Turso](https://turso.tech) database.
No graphics card and no Python. Commands are for Windows PowerShell and work the same in other shells.

## Set up

```powershell
npm run setup                                   # packages, networks (checksums verified), samples, build
Copy-Item backend/.env.example backend/.env     # skip if backend/.env exists
```

Create the database with the Turso dashboard or its command line, then put both values into `backend/.env`:

```powershell
turso db create sightline
turso db show sightline --url                   # TURSO_DATABASE_URL
turso db tokens create sightline                # TURSO_AUTH_TOKEN
```

Tables are created at the first start. Without these values the app starts, live monitoring works, and every page that
needs history says what is missing.

```powershell
npm start                                       # http://localhost:8000
```

### First analysis

Open **Live Monitoring**, choose **Recorded test footage** and press Start. This works without a camera and without a
database. With Turso connected, **Video Inspection** analyses a sample or your own MP4, and **Reports** exports it.

`npm run setup` installs a mountain clip and a night clip. The demonstration also uses a KITTI clip, which is not
redistributed here because of its non-commercial licence. With Python and ffmpeg you can add it yourself:

```powershell
pip install -r experiments/requirements.txt
python experiments/tools/fetch_kitti_subset.py --demo
python experiments/tools/make_kitti_sample.py
```

## Use a phone as the camera

Phones allow the camera only over HTTPS, so this command makes a certificate for your network and prints an address and
an access key:

```powershell
npm run start:phone                             # https://<laptop address>:8443
```

Open the address on the phone, accept the certificate warning, and sign in. Both devices need the same Wi-Fi, and
Windows may ask to allow Node.js through the firewall. Fix the phone level behind the windscreen, set the lens height
in Settings, and let a passenger operate it.

## Android app

`mobile-app/` holds a separate Android app that runs the same method on the phone, without a laptop and without internet
permission. It stores no pictures. It was tested in the emulator, not yet on a real phone. Building needs JDK 17 and the
Android SDK:

```powershell
cd mobile-app
.\gradlew.bat :app:assembleRelease              # app/build/outputs/apk/release/app-release.apk
```

Installation, limits and tests are in [mobile-app/README.md](mobile-app/README.md).

## Develop and test

| Command | Purpose |
|---|---|
| `npm run dev` | Backend on 8000 and interface on 5173, both reloading |
| `npm --prefix backend run dev` | Backend alone |
| `npm --prefix frontend run dev` | Interface alone |
| `npm --prefix backend run models` | Download the networks again and check them |
| `npm test` | Type check, backend tests, interface tests |
| `npm run build` | Production build of both parts |
| `npm --prefix backend run bench` | Speed of the networks on this machine |

Repeating the experiments needs Python and the KITTI recordings. The steps are in
[docs/EXPERIMENTS.md](docs/EXPERIMENTS.md#repeat).

## Troubleshooting

| What you see | What to do |
|---|---|
| Turso is not configured | Set both values in `backend/.env` and restart |
| The package @libsql/client is not installed | Run `npm install` in `backend` |
| Turso refused the access token | Create a new token, replace it in `backend/.env`, restart |
| Port 8000 is already in use | Close the other program, or set `SIGHTLINE_PORT` |
| A model is missing or damaged | Run `npm --prefix backend run models` |
| This page cannot use the camera | Use `localhost`, or `npm run start:phone` for a phone |
| Camera is busy | Close other programs that use it, then start again |
| Results arrive late | Choose a smaller frame height or the fast networks in Settings |

## Documentation

Start with [the architecture](docs/ARCHITECTURE.md), [the speed calculation](docs/SAFE_SPEED_METHODOLOGY.md),
[the experiments](docs/EXPERIMENTS.md) and [the known limitations](docs/KNOWN_LIMITATIONS.md). The rest of `docs`
covers the [API](docs/API.md), [database](docs/DATABASE.md), [networks](docs/MODELS.md),
[security](docs/SECURITY_THREAT_MODEL.md) and [safety case](docs/SAFETY_CASE.md). Prior work is in `research`, and the
competition material in `submission`.

## Licence

The code is under the [MIT licence](LICENSE). The networks and recordings keep their own licences, listed in
[docs/MODELS.md](docs/MODELS.md) and [docs/DATASETS.md](docs/DATASETS.md).

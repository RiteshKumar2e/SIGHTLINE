<div align="center">

<img src="brand/logo-light.svg" alt="SIGHTLINE" width="320">

### A safe speed is not just what the board says. It is what you can see.

SIGHTLINE measures how much clear road a camera can see, allows for how wrong that measurement may be,<br>
and works out the highest speed from which a vehicle could still stop.

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-1f6f43)](LICENSE)
![Node.js 20.11+](https://img.shields.io/badge/node-%E2%89%A520.11-3c873a)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![CPU only](https://img.shields.io/badge/inference-CPU%20only%2C%20no%20GPU-555)
![Android](https://img.shields.io/badge/Android-offline%20app-3ddc84)
![Status](https://img.shields.io/badge/status-research%20prototype-c77700)

**Road Safety Hackathon 2027 · Safer Speeds on Rural Roads and Highways · Team RoverX**

[How it works](#how-it-works) · [Results](#results) · [Quick start](#quick-start) · [Phone and Android](#phone-and-android) · [Documentation](#documentation)

</div>

<br>

<p align="center">
  <img src="docs/images/inspection.jpg" alt="Video Inspection: the original frame and the annotated frame side by side, with a recommended maximum of 32 km/h against a vehicle speed of 63 km/h" width="100%">
  <br><sub>Video Inspection on a recorded rural road. The camera sees about 62 m of clear road. After the uncertainty margin it credits 37 m, which supports 32 km/h. The car was doing 63 km/h.</sub>
</p>

> [!WARNING]
> **SIGHTLINE is a survey and research tool, not a driver aid.** On recordings it had not seen, its safety margin held
> in 72 % of frames where 90 % was intended. It has not been validated on Indian roads. Do not use it to choose a
> speed while driving.

## The problem

A speed limit is the same at noon and in fog. On rural roads, bends, crests, roadside vegetation and darkness often
leave less visible road than a vehicle needs to stop, even at a legal speed. Road engineers have no cheap way to find
those stretches before a crash shows them.

SIGHTLINE puts the two numbers side by side: the speed on the board, and the speed the visible road supports.

## How it works

```mermaid
flowchart LR
  cam[Camera or video] --> seg[Road, lanes, objects]
  seg --> dist[Clear distance and bend]
  dist --> margin[Margin for error]
  margin --> speed[Highest speed that can still stop]
  speed --> risk[Risk, events, report]
  margin -. evidence too weak .-> none[No number]
```

1. **See.** On-device networks find the drivable road, the lane lines and the objects in each frame.
2. **Measure.** The far edge of clear road is turned into a distance from the camera height and angle.
3. **Doubt.** A conformal margin, calibrated on measured errors, shortens that distance to a conservative value.
4. **Decide.** The stopping-sight-distance formula of IRC 66 and IRC 73 turns the credited distance into a speed.
5. **Say so.** When the road is unclear or the evidence is weak, SIGHTLINE gives no number instead of a guess.

The formula and every constant are in [docs/SAFE_SPEED_METHODOLOGY.md](docs/SAFE_SPEED_METHODOLOGY.md).

## Features

<table>
<tr>
<td width="50%"><img src="docs/images/overview.jpg" alt="Overview page"><br><b>Live monitoring</b><br>Laptop or phone camera, with road, lanes, vehicle path and tracked objects drawn on the exact frame each result belongs to. Runs on the processor, no GPU.</td>
<td width="50%"><img src="docs/images/risk.jpg" alt="Risk Analysis page"><br><b>Risk analysis</b><br>Events with a start and an end, the limiting factor behind each warning, and short warning tones.</td>
</tr>
<tr>
<td><img src="docs/images/geometry.jpg" alt="Road Geometry page"><br><b>Road geometry</b><br>Bend, gradient and clear distance along the recording, with a plan view of the road ahead.</td>
<td><img src="docs/images/safe-speed.jpg" alt="Safe Speed calculator"><br><b>Safe speed calculator</b><br>Type in distance, gradient, reaction time and friction, and see every step of the IRC calculation.</td>
</tr>
<tr>
<td><img src="docs/images/report.jpg" alt="Report page"><br><b>Reports for engineers</b><br>Each recording becomes a report as PDF, web page, CSV or JSON, with findings and the frames behind them.</td>
<td valign="top"><br><b>Honest by design</b><br>
Every value is labelled as measured, estimated, assumed or calculated.<br><br>
When the evidence is too weak, no speed is shown.<br><br>
Pictures never leave the device, and live monitoring works without a database or internet.</td>
</tr>
</table>

<sub>Screenshots use a clip from the KITTI dataset (Geiger et al., CC BY-NC-SA 3.0), recorded on the test server with an in-memory database.</sub>

## Results

Measured on the KITTI recordings, which have laser-scanned reference distances. Full method and tables in
[docs/EXPERIMENTS.md](docs/EXPERIMENTS.md).

| Measure | Result |
|---|---|
| Margin held, target 90 %, unseen recordings | **71.9 %** (95 % interval 56.9 to 83.8 %) |
| Margin held, first test with cross-calibration | 87.1 % |
| Held under 25 m / beyond 45 m | 86 % / 53 % |
| Processing time per frame, AMD Ryzen 3 3200U | about 200 ms (benchmark median) |
| Graphics card needed | none |

The margin missed its target. We report that instead of hiding it, and it is why SIGHTLINE is a survey tool today.
What is and is not new: [research/NOVELTY_ASSESSMENT.md](research/NOVELTY_ASSESSMENT.md).

## Quick start

**You need** Node.js 20.11 or newer, a current Chrome or Edge, about 1 GB of disk and, for history, a free
[Turso](https://turso.tech) database. No graphics card and no Python.

```powershell
npm run setup                                   # packages, networks (checksums verified), samples, build
Copy-Item backend/.env.example backend/.env     # skip if backend/.env exists
npm start                                       # http://localhost:8000
```

Then open **Live Monitoring**, choose **Recorded test footage** and press Start. This works without a camera and
without a database.

<details>
<summary><b>Connect the Turso database</b> (for history, Video Inspection and Reports)</summary>

```powershell
turso db create sightline
turso db show sightline --url                   # TURSO_DATABASE_URL
turso db tokens create sightline                # TURSO_AUTH_TOKEN
```

Put both values in `backend/.env` and restart. Tables are created at the first start. Without these values the app
still starts, live monitoring works, and every page that needs history says what is missing.

</details>

<details>
<summary><b>Add the KITTI demonstration clip</b></summary>

`npm run setup` installs a mountain clip and a night clip. The KITTI clip is not redistributed here because of its
non-commercial licence. With Python and ffmpeg you can add it yourself:

```powershell
pip install -r experiments/requirements.txt
python experiments/tools/fetch_kitti_subset.py --demo
python experiments/tools/make_kitti_sample.py
```

</details>

## Phone and Android

**Phone as the camera.** Phones allow the camera only over HTTPS, so this command makes a certificate for your network
and prints an address and an access key:

```powershell
npm run start:phone                             # https://<laptop address>:8443
```

Open the address on the phone, accept the certificate warning and sign in. Both devices need the same Wi-Fi. Fix the
phone level behind the windscreen, set the lens height in Settings, and let a passenger operate it.

**Android app.** [mobile-app/](mobile-app/) runs the same method on the phone itself, with no laptop and no internet
permission, and stores no pictures. It has been tested in the emulator, not yet on a real phone. Building needs JDK 17
and the Android SDK:

```powershell
cd mobile-app
.\gradlew.bat :app:assembleRelease              # app/build/outputs/apk/release/app-release.apk
```

Installation, limits and tests: [mobile-app/README.md](mobile-app/README.md).

## Built with

| Part | Technology |
|---|---|
| Inference | ONNX Runtime on the CPU: YOLOP (road and lanes), YOLOX (objects), Depth Anything V2 small (optional cross-check) |
| Server | Node.js, TypeScript, Express, Socket.IO, OpenCV.js, sharp, ffmpeg, PDFKit, Zod |
| Interface | React, React Router, Vite, TypeScript |
| Storage | Turso (libSQL). Results only, never pictures |
| Mobile | Kotlin Android app, fully offline |

Licences and checksums of every network: [docs/MODELS.md](docs/MODELS.md).

## Develop and test

| Command | Purpose |
|---|---|
| `npm run dev` | Backend on 8000 and interface on 5173, both reloading |
| `npm test` | Type check, backend tests, interface tests |
| `npm run build` | Production build of both parts |
| `npm --prefix backend run models` | Download the networks again and verify them |
| `npm --prefix backend run bench` | Speed of the networks on this machine |

Repeating the experiments needs Python and the KITTI recordings. The steps are in
[docs/EXPERIMENTS.md](docs/EXPERIMENTS.md#repeat).

<details>
<summary><b>Troubleshooting</b></summary>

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

</details>

## Limitations

- No network was trained on Indian roads. There is no class for auto-rickshaws, tractors, carts or potholes.
- On a mountain road in Uttarakhand the road network found no usable road, so SIGHTLINE gave no advice there.
- Friction is a declared scenario. A camera cannot measure it.
- The margin held in 72 % of frames, not the intended 90 %, and fell further beyond 45 m.

Full list: [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

## Roadmap

- Measure 30 road sections in three districts against laser or survey distances.
- Recalibrate the margin on Indian roads and publish the result, whatever it is.
- Test the Android app on real phones in moving vehicles.

The field plan is in [docs/PILOT_PLAN.md](docs/PILOT_PLAN.md).

## Documentation

| Start here | Then |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | [API](docs/API.md) · [Database](docs/DATABASE.md) · [Networks](docs/MODELS.md) |
| [Safe speed method](docs/SAFE_SPEED_METHODOLOGY.md) | [Uncertainty model](docs/UNCERTAINTY_MODEL.md) · [Algorithm](docs/ALGORITHM.md) |
| [Experiments](docs/EXPERIMENTS.md) | [Datasets](docs/DATASETS.md) · [Test results](docs/TEST_RESULTS.md) |
| [Known limitations](docs/KNOWN_LIMITATIONS.md) | [Safety case](docs/SAFETY_CASE.md) · [Security](docs/SECURITY_THREAT_MODEL.md) |

Prior work is in [research/](research/), and the competition material in [submission/](submission/).

## Team

**RoverX** · Ritesh Kumar

## Licence and credits

The code is under the [MIT licence](LICENSE). The networks and recordings keep their own licences:
YOLOP (MIT), YOLOX (Apache-2.0), Depth Anything V2 small (Apache-2.0), KITTI (CC BY-NC-SA 3.0). Details in
[docs/MODELS.md](docs/MODELS.md) and [docs/DATASETS.md](docs/DATASETS.md). Speed formula constants from IRC 66-1976
and IRC 73-2023.

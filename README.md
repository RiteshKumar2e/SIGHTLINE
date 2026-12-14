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
![Status](https://img.shields.io/badge/status-working%20PoC-c77700)

**Road Safety Hackathon 2027 · Team RoverX**

[Demo video](#7-demo-video-and-pitch-deck) · [Pitch deck](#7-demo-video-and-pitch-deck) · [Setup and run](#4-setup-and-run) · [Results](#6-results)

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

## 1. Theme and problem

**Theme:** Safer Speeds on Rural Roads and Highways.

In 2024, rural areas had 70.8 % of India's road deaths, and over-speeding was linked to about 70 % of crashes. A speed
limit is the same at noon and in fog, but bends, crests, roadside vegetation and darkness often leave less visible
road than a vehicle needs to stop, even at a legal speed. Road engineers have no cheap way to find those stretches
before a crash shows them.

**Who gets hurt:** vehicle occupants, two-wheeler riders and pedestrians met beyond a bend, at night or in fog, on
two-lane rural roads and highways.

## 2. Solution overview

SIGHTLINE puts two numbers side by side: the speed on the board, and the speed the visible road supports. A phone or
laptop camera behind the windscreen records the road. For every frame SIGHTLINE estimates the clear distance ahead,
takes off a margin for its own error, and turns what is left into the highest speed from which a vehicle could still
stop. When the evidence is too weak, it gives no number instead of a guess.

**Who uses it:** district road engineers during road safety inspections. A passenger records a road, the engineer
checks the stretches where the visible road does not support the posted speed, and fixes them: cut a hedge, add a sign
or delineator, or lower the limit.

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

<sub>Screenshots use a clip from the KITTI dataset (Geiger et al., CC BY-NC-SA 3.0), recorded on a test server with an in-memory database.</sub>

**What is new:** existing tools either show the posted limit or estimate a distance and trust it. SIGHTLINE counts its
own distance error before it gives a speed, and it is allowed to stay silent.

## 3. How it works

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
4. **Decide.** The stopping-sight-distance formula of IRC 66 and IRC 73 turns the credited distance into a speed:
   `d = v·t + v² / (2·g·(μ + G))`, with reaction time t = 2.5 s and friction μ from 0.40 to 0.35.
5. **Say so.** When the road is unclear or the evidence is weak, SIGHTLINE gives no number.

| Component | Technology |
|---|---|
| Inference | ONNX Runtime on the CPU: YOLOP (road and lanes), YOLOX (objects), Depth Anything V2 small (optional cross-check) |
| Server (`backend/`) | Node.js, TypeScript, Express, Socket.IO, OpenCV.js, sharp, ffmpeg, PDFKit, Zod |
| Interface (`frontend/`) | React, React Router, Vite, TypeScript |
| Android app (`mobile-app/`) | Kotlin and Jetpack Compose, the same method on the phone, no internet permission |
| Storage | Turso (libSQL). Results only, never pictures |
| Experiments (`experiments/`) | Python scripts that calibrate the margin and repeat every result below |

## 4. Setup and run

**You need** Node.js 20.11 or newer, a current Chrome or Edge, and about 1 GB of disk. No graphics card and no
Python. Commands are for Windows PowerShell and work the same in other shells.

```powershell
npm run setup                                   # packages, networks (checksums verified), samples, build
Copy-Item backend/.env.example backend/.env     # skip if backend/.env exists
npm start                                       # open http://localhost:8000
```

**First run:** open **Live Monitoring**, choose **Recorded test footage** and press Start. This works without a camera
and without a database. In the submitted ZIP the networks and two sample clips are already included, so setup only
checks them. From GitHub, setup downloads them.

<details>
<summary><b>History, Video Inspection and Reports</b> (free Turso database)</summary>

```powershell
turso db create sightline
turso db show sightline --url                   # TURSO_DATABASE_URL
turso db tokens create sightline                # TURSO_AUTH_TOKEN
```

Put both values in `backend/.env` and restart. Tables are created at the first start. Without them the app still
starts, live monitoring works, and every page that needs history says what is missing.

</details>

<details>
<summary><b>Phone as the camera</b></summary>

Phones allow the camera only over HTTPS, so this command makes a certificate for your network and prints an address and
an access key:

```powershell
npm run start:phone                             # https://<laptop address>:8443
```

Open the address on the phone, accept the certificate warning and sign in. Both devices need the same Wi-Fi. Fix the
phone level behind the windscreen, set the lens height in Settings, and let a passenger operate it.

</details>

<details>
<summary><b>Android app</b></summary>

`mobile-app/` runs the same method on the phone itself, with no laptop and no internet permission, and stores no
pictures. It has been tested in the emulator, not yet on a real phone. Building needs JDK 17 and the Android SDK:

```powershell
cd mobile-app
.\gradlew.bat :app:assembleRelease              # app/build/outputs/apk/release/app-release.apk
```

</details>

<details>
<summary><b>Add the KITTI clip used in the demo</b></summary>

The KITTI clip is not redistributed because of its non-commercial licence. With Python and ffmpeg you can add it:

```powershell
pip install -r experiments/requirements.txt
python experiments/tools/fetch_kitti_subset.py --demo
python experiments/tools/make_kitti_sample.py
```

</details>

<details>
<summary><b>Develop, test and troubleshoot</b></summary>

| Command | Purpose |
|---|---|
| `npm run dev` | Backend on 8000 and interface on 5173, both reloading |
| `npm test` | Type check, backend tests, interface tests |
| `npm run build` | Production build of both parts |
| `npm --prefix backend run models` | Download the networks again and verify them |
| `npm --prefix backend run bench` | Speed of the networks on this machine |

| What you see | What to do |
|---|---|
| Turso is not configured | Set both values in `backend/.env` and restart |
| Turso refused the access token | Create a new token, replace it in `backend/.env`, restart |
| Port 8000 is already in use | Close the other program, or set `SIGHTLINE_PORT` |
| A model is missing or damaged | Run `npm --prefix backend run models` |
| This page cannot use the camera | Use `localhost`, or `npm run start:phone` for a phone |
| Results arrive late | Choose a smaller frame height or the fast networks in Settings |

</details>

## 5. Data and models

| Item | Used for | Licence |
|---|---|---|
| KITTI raw recordings (Geiger et al.) | Calibration and test, with laser-scanned reference distances and GPS speed | CC BY-NC-SA 3.0 |
| Mountain bend, Uttarakhand (Shyamal, Wikimedia Commons) | Indian hill road, refusal test | CC0 |
| Night fog, dashcam (Renato Lozinšek, Wikimedia Commons) | Night and fog, refusal test | CC BY 3.0 |
| YOLOP, trained on BDD100K | Road and lane lines | MIT |
| YOLOX tiny and nano, trained on COCO | People, animals, two-wheelers, vehicles | Apache-2.0 |
| Depth Anything V2 small | Optional depth cross-check | Apache-2.0 |
| IRC 66-1976, IRC 73-2023 | Reaction time, friction, stopping sight distance | Indian Roads Congress |

No network was trained by us and no weight was changed. Equipment for a survey: a phone with a holder, a common
laptop and one laser rangefinder for checking. No roadside hardware and no graphics card.

## 6. Results

Tested on KITTI recordings, which have laser-scanned reference distances. 11 recordings were kept back until the
method was final and tested once.

| Test | Result |
|---|---|
| Margin held, target 90 %, unseen recordings | **71.9 %** (95 % interval 56.9 to 83.8 %). Target missed |
| Margin held, first test with cross-calibration | 87.1 % |
| Held under 25 m / beyond 45 m | 86 % / 53 % |
| Unsafe speeds found, 140 frames with known speed | 51.4 %, against 5.7 % for a fixed 50 km/h limit |
| Safe speeds wrongly flagged | 59.0 %. Too many false alarms for a driver warning |
| Vehicles found by the object network | 80.0 % (776 labels) |
| Processing time per frame, AMD Ryzen 3 3200U laptop | about 200 ms, 2 to 4 pictures a second |

**Where it fails today**

- **India:** no measured test on Indian roads yet. On the Uttarakhand mountain clip the road network found no usable
  road, so SIGHTLINE gave no advice there.
- **Fog, night, rain:** advice was raised in 14 to 29 % of accepted frames in synthetic weather.
- **People:** 8 of 27 pedestrians and 16 of 42 cyclists were found.
- **Bends and crests:** sharp bends look gentler, and the ground is assumed flat.
- **Friction** is a declared scenario. A camera cannot measure it.

Because the margin missed its target, SIGHTLINE is a survey tool today, not a driver aid.

**Next:** an 8-week pilot on 30 road sections of about 2 km in three districts, measured with a laser rangefinder.
20 sections for adjusting, 10 sealed for one final test. It succeeds if the trusted distance holds in at least 90 % of
positions on 9 of the 10 sealed sections. Running cost after the pilot is mainly staff time and travel.

## 7. Demo video and pitch deck

| | Link |
|---|---|
| Demo video, 1 minute 57 seconds | **[Watch on Google Drive](DEMO_VIDEO_LINK)** |
| Pitch deck, 10 slides (PDF) | **[Open the PDF](https://github.com/RiteshKumar2e/SIGHTLINE/blob/main/submission/SIGHTLINE_Pitch_Deck.pdf)** |
| Source code | [github.com/RiteshKumar2e/SIGHTLINE](https://github.com/RiteshKumar2e/SIGHTLINE) |

## 8. Team

**Team RoverX**

| Member | Built |
|---|---|
| Ritesh Kumar | TEAM_ROLES |

## Licence and credits

The code is under the [MIT licence](LICENSE). The networks and recordings keep their own licences, listed in section 5.
Accident figures are from the brief of the Road Safety Hackathon 2027. Software: ONNX Runtime, OpenCV, React,
Node.js, Kotlin and Jetpack Compose.

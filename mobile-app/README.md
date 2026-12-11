# SIGHTLINE for Android

A native Android app that looks at the road through the phone's camera, estimates how much clear road is visible, and works out the
speed from which a vehicle can still stop in that distance. Everything runs on the phone. The app has no internet permission.

It is a research prototype. It is not a driver assistance system, has no certification, and controls nothing in the vehicle. Read
[what it cannot do](#what-it-cannot-do) before you try it.

This folder is complete in itself. It needs nothing from the rest of the repository, neither to build nor to run.

## Install

You need a phone with Android 8.0 or newer and a 64-bit ARM processor. Nearly all phones of recent years have one. The file is about
41 MB, of which the two networks are 26 MB and the library that runs them 13 MB.

1. Copy `apk/SIGHTLINE-0.1.0.apk` to the phone, or connect the phone with USB debugging and run
   `adb install -r apk/SIGHTLINE-0.1.0.apk`. The folder `apk` is not under version control; a new build appears as
   `app/build/outputs/apk/release/app-release.apk`.
2. Open the file on the phone and allow installing from this source when Android asks.
3. Open SIGHTLINE, then More, Road geometry. Enter the height of the lens above the road, use the phone's own lens values and the
   measured tilt. Without this step every result is marked as low confidence.
4. Try it in a parked vehicle first. [docs/DEVICE_TESTING.md](docs/DEVICE_TESTING.md) has the steps.

Use the release file, not the debug file: Android does not optimise debug builds, so they analyse pictures several times more slowly.
The release file is signed with the debug key of the computer that built it. That is enough to install it by hand. It is not enough to
publish it, and a file built on another computer cannot update it without removing the app first.

## Build

You need a JDK 17 or newer and the Android SDK with platform 36. Put the SDK path into `local.properties`
(`sdk.dir=C\:/Users/you/AppData/Local/Android/Sdk`) or into the variable `ANDROID_HOME`.

```
./gradlew :app:assembleRelease          build the file to install
./gradlew :engine:test                  tests that need no phone
./gradlew :app:connectedDebugAndroidTest   tests on a connected phone or emulator, removes the app afterwards
```

On Windows, use `gradlew.bat`. The first build downloads Gradle and the libraries. The release file holds code for
64-bit ARM phones only and has unused code removed. To try it in an x86_64 emulator, add `-Pemulator`; that file is not for phones.

To publish the app you need your own signing key. Keep it outside this folder and set it in `signingConfigs` through environment
variables. `.gitignore` already refuses key files.

## What it shows

| Screen | Purpose |
| --- | --- |
| Overview | Readiness, start, last session |
| Monitor | Live picture with the recognised road, advised speed, your speed, risk, warnings |
| Safe speed | All speeds side by side with their source, and a calculator for typed situations |
| Risk analysis | Which limit decides, what is uncertain or missing, events with their evidence |
| Road geometry | Camera set-up, measured distances and bends |
| History | Sessions with readings, events and how the phone performed |
| Reports | PDF and CSV files made from a session |
| Settings | Speed source, limits, road, warnings, battery, privacy |
| About | Limits, networks with checksums, licences |

Five kinds of speed are kept apart everywhere: the legal limit (typed), GPS speed (measured), typed speed (for tests), advised speed
(estimated from the camera) and scenario speed (calculator). None of them silently replaces another. If a required input is missing
there is no number, only the reason.

## What it cannot do

- The uncertainty margin held for 72 % of unseen test pictures instead of the intended 90 %.
- The two small networks on the phone were never compared with measured distances. Every result says so and is at best "low confidence".
- It misses obstacles. The small detector found 6 of 27 people and 13 of 42 cyclists in our test. It does not know potholes, speed
  breakers, carts or auto-rickshaws.
- There is no test with measured distances on an Indian road. On an unmarked mountain road it often gives no advice at all.
- It assumes flat ground. Bends under 300 m radius read too wide.
- It does not estimate time to collision or collision probability, because nothing here could justify such a number.

## Documents

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): structure, data flow, decisions
- [docs/MODELS.md](docs/MODELS.md): where the networks come from, tensors, checksums
- [docs/DEVICE_TESTING.md](docs/DEVICE_TESTING.md): what was tested, what was not, and how to test on a phone
- [docs/PRIVACY.md](docs/PRIVACY.md): what is kept and what is not
- [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md): libraries and licences

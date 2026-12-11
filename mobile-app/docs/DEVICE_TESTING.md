# Testing on a device

**The app has not been tried on a physical phone.** It was built, tested on a computer, and run on one emulator. Accuracy on a real
road through a real phone lens, heat, battery use and speed on a real phone are unknown until someone measures them with the steps below.

## What was tested

| What | Where | Result, 11 December 2026 |
| --- | --- | --- |
| Calculation, risk, tracking, events, GPS rules, alerts, pace: 39 tests | Computer | All pass |
| Parity with the main project on 15 real road pictures | Computer, part of the 39 | All agree, see ARCHITECTURE.md |
| Database, settings, deletion, interrupted sessions: 4 tests | Emulator | Pass |
| Networks load, are verified and analyse pictures: 2 tests | Emulator | Pass |
| Every screen opens; monitoring, turning, pause in the background, resume, saving: 2 tests | Emulator | Pass |
| A real road picture in the camera's format, through the running monitor to the number and the critical warning on the screen, and the number disappearing when pictures stop: 1 test | Emulator | Pass |
| Release file: first start, both permission questions, monitoring with GPS, stop, session, PDF, CSV, portrait and landscape | Emulator, by hand | Works |
| The same again after unused code was removed from the release file, built with `-Pemulator` (same program code, other processor library), all screens, settings kept after a restart | Emulator, by hand | Works |
| Narrow screen of 320 dp with text at 130 % | Emulator, by hand | Usable. The cut tab names found there were fixed afterwards and not looked at again at that size |

The emulator was a Pixel-like phone with Android 16 on an x86_64 computer, 3 cores, 2 GB memory, with a drawn house as its camera picture.
There, one picture took 450 to 500 ms in the middle of a quiet session and several seconds while the computer was short of memory. This
says little about a phone.

Not tested at all: any arm processor, Android 8 to 15, real camera lenses, the sound as heard, warnings over another app, GPS while
moving, heat limits, a call or another app taking the camera, long sessions, battery use.

## 1. Parked vehicle

Do this first, with the vehicle parked in a safe place and the engine off.

1. Install the release file, start the app, allow the camera and the precise location.
2. Fix the phone in its holder, lens free of dashboard and wipers. Landscape gives the better view.
3. More, Road geometry: measure the lens height above the road with a tape, take over the field of view that the phone reports, and on
   level ground the measured tilt. Confirm that you measured them.
4. Start monitoring. The road must be tinted where the road is. The yellow line marks how far the advice counts.
5. Put a visible object at 10, 20 and 30 m, measured with a tape, and note the distance shown. Write down both numbers.
6. Settings, Your speed, typed: enter a speed above the advice. The warning must appear and sound within about two seconds. Back to GPS.
7. Cover the lens. The number must vanish within a few seconds.
8. Switch to another app and back, lock and unlock, turn the phone, take a call. Monitoring must pause and go on.
9. Switch off location. Your speed must become "Unknown", not zero and not the typed one.
10. Let it run for 30 minutes. Then open History and note the time for one picture, memory, heat and battery.
11. Make a PDF and a CSV, open both. Delete the session.
12. Switch on flight mode and start again. Everything must work as before.

## 2. Moving

Only when part 1 went well, only with a second person who handles the phone, on a quiet road, within the law. The driver watches the road
and does not follow the advice of the app. Stop if the holder blocks the view or the phone distracts.

Note where the number was wrong, above all where it was too high, and where an obstacle was missed. These notes matter more than how often
it looked right.

## Running the tests on your phone

Switch on USB debugging, connect the phone, then:

```
./gradlew :app:connectedDebugAndroidTest
```

Gradle removes the app afterwards, with its sessions. `RoadTest` and one network test need a picture of a road. They pass over it when there
is none. To include them, install the debug file and the test file yourself and push a picture first:

```
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest
adb install -r -g app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb push road.png /data/local/tmp/kitti_0.png
adb shell run-as org.sightline.mobile sh -c "'mkdir -p files/reference; cp /data/local/tmp/kitti_0.png files/reference/'"
adb shell am instrument -w org.sightline.mobile.test/androidx.test.runner.AndroidJUnitRunner
```

Times of every analysed picture appear in the log after `adb shell setprop log.tag.Sightline DEBUG`, with `adb logcat -s Sightline`.

## After changing the build

Check that the debug file really contains the engine. The Android plugin 9.5.3 once left all of its classes out without an error; the
app then closed at the first screen. `NetworksTest` finds this at once.

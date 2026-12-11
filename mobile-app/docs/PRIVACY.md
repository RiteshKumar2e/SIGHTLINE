# Privacy

**Nothing leaves the phone.** The app has no internet permission, so Android itself prevents it from sending anything. It has no
analytics, advertising or crash reporting of its own. ONNX Runtime, the library that runs the networks, brings code for usage statistics.
Its start is removed from this app and the statistics are switched off as well.

| What | Kept? |
| --- | --- |
| Camera pictures | Never. Each is analysed in memory and overwritten by the next |
| Readings every 5 seconds: advice, distances, risk, your speed | In the app's own database |
| Events with their evidence | In the app's own database |
| GPS accuracy and age | In the app's own database |
| GPS position | Only if you switch on "Keep GPS positions with each session" |
| Time for one picture, processor, memory, battery, heat | In the app's own database |
| Reports | As files inside the app, until you share or delete them |

Phone backups and transfers to a new phone leave this data out. Removing the app removes everything.

You can delete single sessions, single reports, or everything at once in Settings.

## Permissions

| Permission | When it is asked for | Without it |
| --- | --- | --- |
| Camera | When you start monitoring | No monitoring. The other screens work |
| Precise location | When you start monitoring with GPS as the source of your speed | No speed and no risk level. Advice still works |
| Notifications | When you switch on warnings over other apps | Warnings appear only inside the app |

While the camera is in use, Android shows its own indicator and SIGHTLINE shows a notification with a Stop button. By default the camera
is let go as soon as another app comes to the front.

## Sharing a report

Sharing hands the file to the app you choose. A report holds the times of the drive, your speeds and events, but no pictures and no
positions.

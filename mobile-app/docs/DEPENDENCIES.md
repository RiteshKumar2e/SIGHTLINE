# Libraries

All are fetched from Google's Maven repository and Maven Central. Versions are fixed in `gradle/libs.versions.toml`.

| Library | Version | Used for | Licence |
| --- | --- | --- | --- |
| Kotlin, Compose compiler, serialization, coroutines | 2.4.21, 1.12.0, 1.11.0 | Language, stored settings, background work | Apache 2.0 |
| ONNX Runtime for Android | 1.31.1 | Running the networks | MIT |
| Jetpack Compose, Material 3 | BOM 2026.03.01 | Screens | Apache 2.0 |
| CameraX | 1.6.2 | Camera | Apache 2.0 |
| Room | 2.8.5 | Database | Apache 2.0 |
| Lifecycle, Navigation, Activity, Core | 2.10.0, 2.9.8, 1.12.4, 1.17.0 | Android building blocks | Apache 2.0 |
| JUnit 4 | 4.13.2 | Tests only | EPL 1.0 |
| AndroidX Test, Espresso | 1.7.0, 3.7.0 | Tests only | Apache 2.0 |
| ONNX Runtime for Java | 1.20.0 | Tests on a computer only | MIT |

Build tools: Gradle 9.8.1, Android Gradle Plugin 9.5.3, KSP 2.3.15, all Apache 2.0.

Newer versions of Compose, Lifecycle, Navigation and Core exist. They need SDK platform 37 to build.

The desktop build of ONNX Runtime is older than the phone's on purpose. From 1.21 on it needs a newer `msvcp140.dll` than many Windows
JDKs carry, and the test process crashes.

Also included: the fonts Overpass and Overpass Mono, SIL Open Font License 1.1, text in `app/src/main/assets/OFL-Overpass.txt`; and the
two networks, see [MODELS.md](MODELS.md).

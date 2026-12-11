plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    // The phone build supplies onnxruntime-android, which has the same Java API.
    compileOnly(libs.onnxruntime.jvm)
    api(libs.serialization.json)
    testImplementation(libs.onnxruntime.jvm)
    testImplementation(libs.junit)
}

tasks.test {
    // Reference pictures are not part of the repository. The whole-frame parity test is skipped without them.
    systemProperty("sightline.networks", rootDir.resolve("app/src/main/assets/networks").path)
    systemProperty("sightline.reference", rootDir.resolve(".local/reference").path)
    testLogging { events("failed", "skipped"); showStandardStreams = true }
    maxHeapSize = "2g"
}

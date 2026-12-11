plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

android {
    namespace = "org.sightline.mobile"
    compileSdk = 36

    defaultConfig {
        applicationId = "org.sightline.mobile"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildTypes {
        // x86_64 is for the emulator. Phones need arm64 only, and each further processor type adds about 13 MB.
        debug { ndk { abiFilters += listOf("arm64-v8a", "x86_64") } }
        release {
            ndk { abiFilters += if (providers.gradleProperty("emulator").isPresent) listOf("x86_64") else listOf("arm64-v8a") }
            // Optimised by Android, unlike a debug build. Signed with this computer's debug key, which is enough to
            // install it by hand and not enough to publish it. No signing key is stored in this project.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true }
    // The networks are read straight from the installed file, which works only when they are not compressed.
    androidResources { noCompress += "onnx" }
    packaging { jniLibs.useLegacyPackaging = true } // smaller to send, unpacked once when installed
    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }
    sourceSets["androidTest"].assets.directories.add("$projectDir/schemas")
}

ksp { arg("room.schemaLocation", "$projectDir/schemas") }

// The engine goes in as a finished jar. As a normal project dependency, the Android plugin 9.5.3 left every class of it out of
// debug builds without reporting an error; release builds were complete. Its own dependency is therefore listed here too.
val engineJar = configurations.create("engineJar") { isCanBeConsumed = false; isTransitive = false }

dependencies {
    engineJar(project(":engine"))
    implementation(files(engineJar))
    implementation(libs.serialization.json)
    implementation(libs.onnxruntime.android)
    implementation(libs.coroutines.android)
    implementation(libs.core.ktx)
    implementation(libs.activity.compose)
    implementation(libs.navigation.compose)
    implementation(libs.lifecycle.service)
    implementation(libs.lifecycle.process)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.lifecycle.viewmodel.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    implementation(libs.camera.core)
    implementation(libs.camera.camera2)
    implementation(libs.camera.lifecycle)
    implementation(libs.camera.view)
    implementation(libs.room.runtime)
    implementation(libs.room.ktx)
    ksp(libs.room.compiler)
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.espresso.core)
    androidTestImplementation(libs.androidx.runner)
    androidTestImplementation(libs.androidx.rules)
    debugImplementation(libs.compose.ui.test.manifest)
}

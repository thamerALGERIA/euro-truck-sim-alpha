plugins {
    id("com.android.application")
}

android {
    namespace = "com.atlashaul.trucksim"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.atlashaul.trucksim"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0-alpha"
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".alpha"
            isDebuggable = true
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // Zero external dependencies — pure Android SDK WebView + Sensors + Haptics
}

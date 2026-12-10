import java.util.Properties

// Native Android client. The web portal/API remains the source of truth for data and roles.

plugins {
    id("com.android.application")
}

android {
    namespace = "com.dnhlab.complaints"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.dnhlab.complaints"
        minSdk = 21
        targetSdk = 35
        versionCode = 3
        versionName = "2.0.0-native"
        resValue("string", "app_name", "DNH ICT Lab")
        resValue("string", "launcher_name", "DNH ICT Lab")
        resValue("string", "launcher_name", "DNH ICT Lab")
        // Keep only English resources from libraries (removes ~80 translations)
        resourceConfigurations += listOf("en")
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // Smaller APK: no dependency metadata blob, no unneeded META-INF files
    dependenciesInfo { includeInApk = false; includeInBundle = false }
    packaging {
        resources.excludes += listOf("META-INF/*.version", "META-INF/**/*.kotlin_module", "kotlin/**", "DebugProbesKt.bin")
    }
}

dependencies {
}

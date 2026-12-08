import java.util.Properties

// Standalone offline CCTV quotation app. Release signing may be configured locally.

plugins {
    id("com.android.application")
}

android {
    namespace = "com.sachininfotech.cctvquotes"
    compileSdk = 36
    buildToolsVersion = "36.1.0"

    defaultConfig {
        applicationId = "com.sachininfotech.cctvquotes"
        minSdk = 21
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        resValue("string", "app_name", "CCTV Quotation Studio")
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
    implementation("androidx.core:core:1.15.0")
}

import java.util.Properties

// Trusted Web Activity wrapper for https://dnh-lab-complaints.netlify.app
// The app contains NO custom code: android-browser-helper's LauncherActivity opens the PWA
// full-screen in the user's browser engine (Chrome). Result: an APK of well under 1 MB.

val siteHost = "dnh-lab-complaints.netlify.app"
val startUrl = "https://$siteHost/"

// Release signing comes from android/keystore.properties (git-ignored). Never commit the keystore.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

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
        versionCode = 1
        versionName = "1.0.0"

        manifestPlaceholders["hostName"] = siteHost
        manifestPlaceholders["defaultUrl"] = startUrl
        resValue("string", "app_name", "DNH Lab Complaints")
        resValue("string", "launcher_name", "Lab Complaints")
        // Keep only English resources from libraries (removes ~80 translations)
        resourceConfigurations += listOf("en")
    }

    signingConfigs {
        if (keystoreProps.isNotEmpty()) {
            create("release") {
                storeFile = file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (keystoreProps.isNotEmpty()) signingConfig = signingConfigs.getByName("release")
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
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.6.2")
}

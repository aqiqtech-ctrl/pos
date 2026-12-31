plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val keystorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH")

android {
    namespace = "com.aqiqtech.pos"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.aqiqtech.pos" // registered with NearPay (production) and Google Play: never change it
        minSdk = 28
        targetSdk = 35
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "0.1.$versionCode"
    }

    // two apps that can be installed side by side
    flavorDimensions += "cards"
    productFlavors {
        create("sandbox") { // test taps, no real money. NearPay's sandbox knows it by this name
            dimension = "cards"
            applicationIdSuffix = ".sandbox"
            buildConfigField("boolean", "CARD_LIVE", "false")
            resValue("string", "app_name", "Aqiq POS Test")
        }
        create("live") { // real money
            dimension = "cards"
            buildConfigField("boolean", "CARD_LIVE", "true")
            resValue("string", "app_name", "Aqiq POS")
        }
    }
    buildFeatures { buildConfig = true }

    signingConfigs {
        if (keystorePath != null) create("release") {
            storeFile = file(keystorePath)
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = "aqiq-pos"
            keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("io.nearpay:terminalsdk-release:0.2.8")
    implementation("com.google.android.gms:play-services-location:20.0.0")
}

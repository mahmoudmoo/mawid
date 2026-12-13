plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

/*
 * Release signing (MAW-34, ready for MAW-26). When MAWID_KEYSTORE_PATH is set, the release build is
 * signed with exactly that keystore, so the APK's SHA-1 is the one registered on the Google Android
 * OAuth client. The other variables default to a standard debug keystore (alias androiddebugkey,
 * passwords "android"); MAW-26's release keystore uses the same variables with its own values.
 * Without MAWID_KEYSTORE_PATH (local builds, CI), release falls back to the normal debug signing.
 */
val mawidKeystorePath: String? = System.getenv("MAWID_KEYSTORE_PATH")?.trim()?.takeIf { it.isNotEmpty() }

fun envOr(name: String, default: String): String =
    System.getenv(name)?.takeIf { it.isNotEmpty() } ?: default

android {
    namespace = "com.mawid.app"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        // flutter_local_notifications uses java.time on older Android versions.
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_11.toString()
    }

    defaultConfig {
        applicationId = "com.mawid.app"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        // 23 = Android 6: required by flutter_secure_storage (Keystore-backed encryption).
        minSdk = 23
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (mawidKeystorePath != null) {
            create("mawid") {
                val keystore = file(mawidKeystorePath)
                if (!keystore.isFile) {
                    throw GradleException("MAWID_KEYSTORE_PATH points at a missing file: $mawidKeystorePath")
                }
                storeFile = keystore
                storePassword = envOr("MAWID_KEYSTORE_PASSWORD", "android")
                keyAlias = envOr("MAWID_KEY_ALIAS", "androiddebugkey")
                keyPassword = envOr("MAWID_KEY_PASSWORD", "android")
            }
        }
    }

    buildTypes {
        release {
            // The configured keystore when MAWID_KEYSTORE_PATH is set, else the local debug key.
            signingConfig = signingConfigs.getByName(if (mawidKeystorePath != null) "mawid" else "debug")
        }
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
}

flutter {
    source = "../.."
}

# R8 rules for the release APK. The Flutter Gradle plugin applies `android/app/proguard-rules.pro`
# automatically (next to its own flutter_proguard_rules.pro) whenever R8 runs.

# Google sign-in runs through Credential Manager, which finds its Play Services provider by
# reflection. The library's own consumer rule keeps only the provider class; Google's
# Credential Manager guide asks apps to keep the whole package so a release build can never
# strip a class the provider loads at runtime ("no provider dependencies found").
# https://developer.android.com/identity/sign-in/credential-manager#proguard
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** {
  *;
}

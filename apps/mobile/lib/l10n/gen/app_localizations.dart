import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_ar.dart';
import 'app_localizations_en.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'gen/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale) : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate = _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('ar'), Locale('en')];

  /// App name shown in the task switcher and browser tab.
  ///
  /// In en, this message translates to:
  /// **'Mawid'**
  String get appTitle;

  /// Screen-reader label of the bottom tab bar.
  ///
  /// In en, this message translates to:
  /// **'Main navigation'**
  String get mainNavLabel;

  /// Patient tab: doctors and specialties.
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get tabHome;

  /// Patient tab: chat with the AI assistant.
  ///
  /// In en, this message translates to:
  /// **'Assistant'**
  String get tabAssistant;

  /// Patient tab: the patient's own bookings.
  ///
  /// In en, this message translates to:
  /// **'Bookings'**
  String get tabBookings;

  /// Doctor tab: today's patients.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get tabToday;

  /// Doctor tab: blocked hours and days.
  ///
  /// In en, this message translates to:
  /// **'Time off'**
  String get tabTimeOff;

  /// Language switch button: the name of the OTHER language, written in that language.
  ///
  /// In en, this message translates to:
  /// **'العربية'**
  String get switchLanguage;

  /// Screen-reader hint of the language switch.
  ///
  /// In en, this message translates to:
  /// **'Switch the app language to Arabic'**
  String get switchLanguageHint;

  /// Sign-out button.
  ///
  /// In en, this message translates to:
  /// **'Sign out'**
  String get signOut;

  /// Body of placeholder screens.
  ///
  /// In en, this message translates to:
  /// **'This screen is coming soon.'**
  String get comingSoon;

  /// Debug-only screen that calls GET /health.
  ///
  /// In en, this message translates to:
  /// **'API status'**
  String get apiStatusTitle;

  /// Debug-only button that opens the API status screen.
  ///
  /// In en, this message translates to:
  /// **'API status (debug)'**
  String get apiStatusOpen;

  /// Shown when GET /health answers ok.
  ///
  /// In en, this message translates to:
  /// **'The API is up'**
  String get apiStatusOk;

  /// Deployed API build.
  ///
  /// In en, this message translates to:
  /// **'Version: {version}'**
  String apiStatusVersion(String version);

  /// API process uptime in seconds.
  ///
  /// In en, this message translates to:
  /// **'Uptime: {seconds} s'**
  String apiStatusUptime(int seconds);

  /// Retry button on error states.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get retry;

  /// Network failure or timeout.
  ///
  /// In en, this message translates to:
  /// **'Can\'t reach the server. Check your connection and try again.'**
  String get errorNetwork;

  /// Any other failure.
  ///
  /// In en, this message translates to:
  /// **'Something went wrong. Please try again.'**
  String get errorGeneric;

  /// Request id shown under an error so support can find it in the logs.
  ///
  /// In en, this message translates to:
  /// **'Reference: {requestId}'**
  String errorReference(String requestId);

  /// Sign-in screen subtitle.
  ///
  /// In en, this message translates to:
  /// **'Welcome back. Book your doctor in seconds.'**
  String get authSubtitleSignIn;

  /// Sign-up screen subtitle.
  ///
  /// In en, this message translates to:
  /// **'Create your account and book your doctor in seconds.'**
  String get authSubtitleSignUp;

  /// Google sign-in button label (Android; on the web Google renders its own label).
  ///
  /// In en, this message translates to:
  /// **'Continue with Google'**
  String get continueWithGoogle;

  /// Divider between Google and email sign-in.
  ///
  /// In en, this message translates to:
  /// **'or'**
  String get authOr;

  /// Sign-up name field label.
  ///
  /// In en, this message translates to:
  /// **'Full name'**
  String get fieldFullName;

  /// Sign-up name field placeholder.
  ///
  /// In en, this message translates to:
  /// **'Youssef Ali'**
  String get fieldFullNameHint;

  /// Email field label.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get fieldEmail;

  /// Email field placeholder (an address, kept in Latin script).
  ///
  /// In en, this message translates to:
  /// **'youssef@example.com'**
  String get fieldEmailHint;

  /// Password field label.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get fieldPassword;

  /// Tooltip of the show-password toggle.
  ///
  /// In en, this message translates to:
  /// **'Show password'**
  String get showPassword;

  /// Tooltip of the hide-password toggle.
  ///
  /// In en, this message translates to:
  /// **'Hide password'**
  String get hidePassword;

  /// Primary button of the sign-in form.
  ///
  /// In en, this message translates to:
  /// **'Sign in'**
  String get signInAction;

  /// Primary button of the sign-up form.
  ///
  /// In en, this message translates to:
  /// **'Create account'**
  String get signUpAction;

  /// Link that switches the form to sign-up.
  ///
  /// In en, this message translates to:
  /// **'New here? Create an account'**
  String get switchToSignUp;

  /// Link that switches the form to sign-in.
  ///
  /// In en, this message translates to:
  /// **'Already have an account? Sign in'**
  String get switchToSignIn;

  /// Name field validation.
  ///
  /// In en, this message translates to:
  /// **'Enter your full name (at least 2 characters).'**
  String get validationNameRequired;

  /// Email field empty.
  ///
  /// In en, this message translates to:
  /// **'Enter your email.'**
  String get validationEmailRequired;

  /// Email field malformed.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid email address.'**
  String get validationEmailInvalid;

  /// Password field empty.
  ///
  /// In en, this message translates to:
  /// **'Enter your password.'**
  String get validationPasswordRequired;

  /// Sign-up password too short.
  ///
  /// In en, this message translates to:
  /// **'Use at least 8 characters.'**
  String get validationPasswordTooShort;

  /// Login rejected by the API.
  ///
  /// In en, this message translates to:
  /// **'Wrong email or password.'**
  String get errorInvalidCredentials;

  /// Signup with a used email.
  ///
  /// In en, this message translates to:
  /// **'This email already has an account. Try signing in.'**
  String get errorEmailTaken;

  /// Rate limited by the API.
  ///
  /// In en, this message translates to:
  /// **'Too many attempts. Wait a minute and try again.'**
  String get errorRateLimited;

  /// Google sign-in failed on the device or the API rejected the token.
  ///
  /// In en, this message translates to:
  /// **'Google sign-in didn\'t work. Please try again.'**
  String get errorGoogleFailed;

  /// API refused a Google account whose email Google has not verified.
  ///
  /// In en, this message translates to:
  /// **'Your Google account email isn\'t verified yet. Verify it with Google, then try again.'**
  String get errorGoogleEmailUnverified;

  /// The API has Google sign-in turned off.
  ///
  /// In en, this message translates to:
  /// **'Google sign-in isn\'t available right now. Use your email and password.'**
  String get errorGoogleDisabled;

  /// Screen-reader label of the avatar menu.
  ///
  /// In en, this message translates to:
  /// **'Account menu'**
  String get accountMenuLabel;

  /// Screen-reader label of the splash spinner.
  ///
  /// In en, this message translates to:
  /// **'Loading'**
  String get loadingLabel;

  /// Heading shown to clinic admins.
  ///
  /// In en, this message translates to:
  /// **'Use the web dashboard'**
  String get useWebTitle;

  /// Explains why admins cannot use the app.
  ///
  /// In en, this message translates to:
  /// **'Clinic accounts are managed from the web dashboard, not from this app.'**
  String get useWebBody;

  /// Link to the web dashboard.
  ///
  /// In en, this message translates to:
  /// **'Open the dashboard'**
  String get useWebOpen;

  /// Shown when the dashboard link cannot be opened.
  ///
  /// In en, this message translates to:
  /// **'Could not open the link. Open the dashboard in your browser.'**
  String get useWebOpenFailed;
}

class _AppLocalizationsDelegate extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) => <String>['ar', 'en'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'ar':
      return AppLocalizationsAr();
    case 'en':
      return AppLocalizationsEn();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}

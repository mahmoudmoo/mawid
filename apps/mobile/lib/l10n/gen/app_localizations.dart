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

  /// Login screen heading.
  ///
  /// In en, this message translates to:
  /// **'Welcome to Mawid'**
  String get loginTitle;

  /// Placeholder login text until real sign-in lands.
  ///
  /// In en, this message translates to:
  /// **'Sign-in is coming soon. Preview the app as:'**
  String get loginPreviewSubtitle;

  /// Preview the patient app.
  ///
  /// In en, this message translates to:
  /// **'Patient'**
  String get loginAsPatient;

  /// Preview the doctor app.
  ///
  /// In en, this message translates to:
  /// **'Doctor'**
  String get loginAsDoctor;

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

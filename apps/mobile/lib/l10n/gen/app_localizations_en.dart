// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'Mawid';

  @override
  String get mainNavLabel => 'Main navigation';

  @override
  String get tabHome => 'Home';

  @override
  String get tabAssistant => 'Assistant';

  @override
  String get tabBookings => 'Bookings';

  @override
  String get tabToday => 'Today';

  @override
  String get tabTimeOff => 'Time off';

  @override
  String get switchLanguage => 'العربية';

  @override
  String get switchLanguageHint => 'Switch the app language to Arabic';

  @override
  String get loginTitle => 'Welcome to Mawid';

  @override
  String get loginPreviewSubtitle => 'Sign-in is coming soon. Preview the app as:';

  @override
  String get loginAsPatient => 'Patient';

  @override
  String get loginAsDoctor => 'Doctor';

  @override
  String get signOut => 'Sign out';

  @override
  String get comingSoon => 'This screen is coming soon.';

  @override
  String get apiStatusTitle => 'API status';

  @override
  String get apiStatusOpen => 'API status (debug)';

  @override
  String get apiStatusOk => 'The API is up';

  @override
  String apiStatusVersion(String version) {
    return 'Version: $version';
  }

  @override
  String apiStatusUptime(int seconds) {
    return 'Uptime: $seconds s';
  }

  @override
  String get retry => 'Retry';

  @override
  String get errorNetwork => 'Can\'t reach the server. Check your connection and try again.';

  @override
  String get errorGeneric => 'Something went wrong. Please try again.';

  @override
  String errorReference(String requestId) {
    return 'Reference: $requestId';
  }
}

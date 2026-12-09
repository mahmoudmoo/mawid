// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Arabic (`ar`).
class AppLocalizationsAr extends AppLocalizations {
  AppLocalizationsAr([String locale = 'ar']) : super(locale);

  @override
  String get appTitle => 'موعد';

  @override
  String get mainNavLabel => 'التنقل الرئيسي';

  @override
  String get tabHome => 'الرئيسية';

  @override
  String get tabAssistant => 'المساعد';

  @override
  String get tabBookings => 'حجوزاتي';

  @override
  String get tabToday => 'النهارده';

  @override
  String get tabTimeOff => 'الإجازات';

  @override
  String get switchLanguage => 'English';

  @override
  String get switchLanguageHint => 'غيّر لغة التطبيق للإنجليزي';

  @override
  String get loginTitle => 'أهلاً بيك في موعد';

  @override
  String get loginPreviewSubtitle => 'تسجيل الدخول جاي قريب. جرّب التطبيق كـ:';

  @override
  String get loginAsPatient => 'مريض';

  @override
  String get loginAsDoctor => 'دكتور';

  @override
  String get signOut => 'خروج';

  @override
  String get comingSoon => 'الشاشة دي جاية قريب.';

  @override
  String get apiStatusTitle => 'حالة السيرفر';

  @override
  String get apiStatusOpen => 'حالة السيرفر (للمطورين)';

  @override
  String get apiStatusOk => 'السيرفر شغال';

  @override
  String apiStatusVersion(String version) {
    return 'الإصدار: $version';
  }

  @override
  String apiStatusUptime(int seconds) {
    return 'شغال من: $seconds ثانية';
  }

  @override
  String get retry => 'حاول تاني';

  @override
  String get errorNetwork => 'مش قادرين نوصل للسيرفر. اتأكد من النت وحاول تاني.';

  @override
  String get errorGeneric => 'حصلت مشكلة. حاول تاني.';

  @override
  String errorReference(String requestId) {
    return 'رقم المرجع: $requestId';
  }
}

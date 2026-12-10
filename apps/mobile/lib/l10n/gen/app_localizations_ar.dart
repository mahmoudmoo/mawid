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

  @override
  String get authSubtitleSignIn => 'أهلاً بيك تاني. احجز دكتورك في ثواني.';

  @override
  String get authSubtitleSignUp => 'اعمل حسابك واحجز دكتورك في ثواني.';

  @override
  String get continueWithGoogle => 'الدخول بجوجل';

  @override
  String get authOr => 'أو';

  @override
  String get fieldFullName => 'الاسم بالكامل';

  @override
  String get fieldFullNameHint => 'يوسف علي';

  @override
  String get fieldEmail => 'الإيميل';

  @override
  String get fieldEmailHint => 'youssef@example.com';

  @override
  String get fieldPassword => 'كلمة السر';

  @override
  String get showPassword => 'أظهر كلمة السر';

  @override
  String get hidePassword => 'اخفي كلمة السر';

  @override
  String get signInAction => 'تسجيل الدخول';

  @override
  String get signUpAction => 'إنشاء الحساب';

  @override
  String get switchToSignUp => 'أول مرة؟ اعمل حساب';

  @override
  String get switchToSignIn => 'عندك حساب؟ سجّل دخول';

  @override
  String get validationNameRequired => 'اكتب اسمك بالكامل (حرفين على الأقل).';

  @override
  String get validationEmailRequired => 'اكتب الإيميل بتاعك.';

  @override
  String get validationEmailInvalid => 'اكتب إيميل صحيح.';

  @override
  String get validationPasswordRequired => 'اكتب كلمة السر.';

  @override
  String get validationPasswordTooShort => 'استخدم 8 حروف على الأقل.';

  @override
  String get errorInvalidCredentials => 'الإيميل أو كلمة السر غلط.';

  @override
  String get errorEmailTaken => 'الإيميل ده عليه حساب بالفعل. جرّب تسجّل دخول.';

  @override
  String get errorRateLimited => 'محاولات كتير. استنى دقيقة وحاول تاني.';

  @override
  String get errorGoogleFailed => 'الدخول بجوجل منجحش. حاول تاني.';

  @override
  String get errorGoogleEmailUnverified =>
      'إيميل حساب جوجل بتاعك لسه متأكدش. أكّده من جوجل وحاول تاني.';

  @override
  String get errorGoogleDisabled => 'الدخول بجوجل مش متاح دلوقتي. ادخل بالإيميل وكلمة السر.';

  @override
  String get accountMenuLabel => 'قائمة الحساب';

  @override
  String get loadingLabel => 'جاري التحميل';

  @override
  String get useWebTitle => 'استخدم لوحة التحكم على الويب';

  @override
  String get useWebBody => 'حسابات العيادات بتتدار من لوحة التحكم على الويب، مش من التطبيق ده.';

  @override
  String get useWebOpen => 'افتح لوحة التحكم';

  @override
  String get useWebOpenFailed => 'مقدرناش نفتح اللينك. افتح لوحة التحكم من المتصفح.';
}

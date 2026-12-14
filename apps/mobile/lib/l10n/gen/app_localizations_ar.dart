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
  String get demoTitle => 'جرّب النسخة التجريبية كـ';

  @override
  String get demoPatient => 'مريض';

  @override
  String get demoDoctor => 'دكتور';

  @override
  String get demoNote => 'من غير تسجيل. بيانات تجريبية بتتصفّر كل ليلة.';

  @override
  String get assistantDemoLimit => 'وصلت للحد اليومي للمساعد في النسخة التجريبية. جرّب تاني بكرة.';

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
  String get errorGoogleMisconfigured =>
      'جوجل مقبلش الدخول من النسخة دي من التطبيق. ادخل بالإيميل وكلمة السر دلوقتي.';

  @override
  String get errorGoogleInterrupted => 'الدخول بجوجل اتقطع. حاول تاني.';

  @override
  String errorDetails(String details) {
    return 'التفاصيل: $details';
  }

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

  @override
  String get timeOffIntro =>
      'اقفل ساعات أو يوم كامل. المرضى مش هيقدروا يحجزوها، والمساعد مش هيعرضها.';

  @override
  String get timeOffDay => 'اليوم';

  @override
  String get timeOffFrom => 'من';

  @override
  String get timeOffTo => 'إلى';

  @override
  String get timeOffReason => 'السبب (اختياري)';

  @override
  String get timeOffReasonHint => 'مثلًا: مؤتمر';

  @override
  String get timeOffBlock => 'اقفل الوقت ده';

  @override
  String get timeOffBlocking => 'جارٍ القفل…';

  @override
  String get timeOffNotifyInfo => 'المرضى اللي حاجزين في الوقت ده هتوصلهم رسالة يأجّلوا فيها.';

  @override
  String get timeOffEndBeforeStart => 'الـ \"إلى\" لازم تكون بعد الـ \"من\"';

  @override
  String timeOffClosedDay(String day) {
    return '$day (مقفول)';
  }

  @override
  String get timeOffNoOpenDays => 'لسه ماعندكش أيام شغل. اطلب من العيادة تحدد مواعيدك.';

  @override
  String get timeOffBlockedTitle => 'الأوقات المقفولة';

  @override
  String get timeOffEmpty => 'مفيش حاجة مقفولة.';

  @override
  String get timeOffUnblock => 'افتحه';

  @override
  String get timeOffUnblockTitle => 'تفتح الوقت ده؟';

  @override
  String timeOffUnblockBody(String when) {
    return 'المرضى هيقدروا يحجزوا $when تاني.';
  }

  @override
  String get timeOffBlocked => 'اتقفل الوقت.';

  @override
  String get timeOffUnblocked => 'اتفتح الوقت.';

  @override
  String timeOffAffected(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count حجز متأثر بالوقت ده ومحتاج إعادة جدولة.',
      few: '$count حجوزات متأثرة بالوقت ده ومحتاجة إعادة جدولة.',
      two: 'حجزين متأثرين بالوقت ده ومحتاجين إعادة جدولة.',
      one: 'حجز واحد متأثر بالوقت ده ومحتاج إعادة جدولة.',
      zero: 'مفيش حجوزات متأثرة.',
    );
    return '$_temp0';
  }

  @override
  String timeOffWhen(String date, String from, String to) {
    return '$date · $from – $to';
  }

  @override
  String timeOffWhenSpan(String from, String to) {
    return '$from – $to';
  }

  @override
  String timeOffDateTime(String date, String time) {
    return '$date $time';
  }

  @override
  String get timeOffWeekTitle => 'الأسبوع ده';

  @override
  String get timeOffWeekBookings => 'حجز';

  @override
  String get timeOffWeekAssistant => 'بالمساعد';

  @override
  String get timeOffWeekNoShows => 'غياب';

  @override
  String get timeOffWeekNoData => 'لسه مفيش بيانات';

  @override
  String get timeAm => 'ص';

  @override
  String get timePm => 'م';

  @override
  String get cancel => 'إلغاء';

  @override
  String homeGreetingMorning(String name) {
    return 'صباح الخير يا $name';
  }

  @override
  String homeGreetingAfternoon(String name) {
    return 'نهارك سعيد يا $name';
  }

  @override
  String homeGreetingEvening(String name) {
    return 'مساء الخير يا $name';
  }

  @override
  String get homeTitle => 'عايز تكشف عند مين؟';

  @override
  String get chatBannerTitle => 'احجز بالشات';

  @override
  String get chatBannerBody => '«عايز دكتور أسنان الخميس بعد 4» — والمساعد يكمّل.';

  @override
  String get specialtiesTitle => 'التخصصات';

  @override
  String get specialtyAll => 'الكل';

  @override
  String get doctorsTitle => 'الدكاترة';

  @override
  String get doctorsEmpty => 'مفيش دكاترة في التخصص ده';

  @override
  String doctorSubtitle(String specialty, String fee) {
    return '$specialty · $fee';
  }

  @override
  String feeEgp(int fee) {
    return '$fee ج.م';
  }

  @override
  String nextFree(String when) {
    return 'أقرب ميعاد: $when';
  }

  @override
  String get nextFreeNone => 'مفيش مواعيد فاضية في الأسبوعين الجايين';

  @override
  String get nextFreeLoading => 'بنشوف المواعيد…';

  @override
  String ratingSemantics(String rating) {
    return 'التقييم $rating من 5';
  }

  @override
  String get doctorScreenTitle => 'احجز زيارة';

  @override
  String doctorRatingLine(String rating, int count) {
    return '$rating ★ · $count تقييم';
  }

  @override
  String get statFee => 'الكشف';

  @override
  String get statVisit => 'المدة';

  @override
  String get statReviews => 'التقييمات';

  @override
  String visitMinutes(int minutes) {
    return '$minutes دقيقة';
  }

  @override
  String get chooseDay => 'اختار اليوم';

  @override
  String get chooseTime => 'اختار الميعاد';

  @override
  String get dayClosed => 'مغلق';

  @override
  String get timesHelper => 'المواعيد المشطوبة محجوزة بالفعل.';

  @override
  String get timesEmptyDay => 'مفيش مواعيد فاضية في اليوم ده.';

  @override
  String slotTaken(String time) {
    return '$time، محجوز';
  }

  @override
  String bookFor(String when) {
    return 'احجز $when';
  }

  @override
  String get bookPickTime => 'اختار ميعاد عشان تكمّل';

  @override
  String get confirmTitle => 'تأكيد الحجز';

  @override
  String get skeletonLabel => 'بنحمّل';

  @override
  String get confirmRowDoctor => 'الدكتور';

  @override
  String get confirmRowSpecialty => 'التخصص';

  @override
  String get confirmRowDay => 'اليوم';

  @override
  String get confirmRowTime => 'الساعة';

  @override
  String get confirmRowFee => 'الكشف';

  @override
  String get confirmPaymentNote => 'الدفع في العيادة. الإلغاء مجاني لحد قبل الميعاد بساعتين.';

  @override
  String get confirmAction => 'تأكيد';

  @override
  String get confirmChangeTime => 'غيّر الميعاد';

  @override
  String get bookSlotTaken => 'حد لسه حاجز الميعاد ده. اختار ميعاد تاني.';

  @override
  String get bookTimeUnavailable => 'الميعاد ده مبقاش متاح. اختار ميعاد تاني.';

  @override
  String get snackBooked => 'الحجز اتأكد';

  @override
  String get snackCancelled => 'الحجز اتلغى';

  @override
  String snackMoved(String when) {
    return 'الحجز اتأجل لـ $when';
  }

  @override
  String get bookedTitle => 'الحجز اتأكد';

  @override
  String get bookedSubtitle => 'هنفكّرك قبل الميعاد بـ 24 ساعة.';

  @override
  String get bookedSubtitleNoReminders => 'الحجز اتسجّل. هتلاقيه في حجوزاتي.';

  @override
  String get bookedViewBookings => 'شوف حجوزاتي';

  @override
  String get bookedBackHome => 'الرئيسية';

  @override
  String get bookingsTitle => 'حجوزاتي';

  @override
  String get bookingsUpcoming => 'الجاية';

  @override
  String get bookingsPast => 'القديمة';

  @override
  String get bookingsEmptyTitle => 'مفيش حجوزات جاية';

  @override
  String get bookingsEmptyBody => 'دوّر على دكتور واحجز زيارتك.';

  @override
  String get bookingsFindDoctor => 'دوّر على دكتور';

  @override
  String get bookingsReminderNote => 'هنبعت تذكير قبل كل ميعاد بـ 24 ساعة.';

  @override
  String get statusConfirmed => 'مؤكّد';

  @override
  String get statusRescheduled => 'اتنقل';

  @override
  String bookingMovedTo(String when) {
    return 'اتنقل لـ $when';
  }

  @override
  String slotCurrent(String time) {
    return '$time، حجزك الحالي';
  }

  @override
  String get statusCancelled => 'ملغي';

  @override
  String get statusAttended => 'تم';

  @override
  String get statusNoShow => 'ما حضرش';

  @override
  String get statusCompleted => 'خلص';

  @override
  String get sourceApp => 'اتحجز من التطبيق';

  @override
  String get sourceAgent => 'اتحجز بالمساعد';

  @override
  String get sourcePhone => 'اتحجز من العيادة';

  @override
  String bookingMeta(String source, String code) {
    return '$source · $code';
  }

  @override
  String get bookingReschedule => 'تأجيل';

  @override
  String get bookingCancel => 'إلغاء';

  @override
  String get bookingCancelQuestion => 'تلغي الحجز ده؟';

  @override
  String get bookingCancelKeep => 'سيبه';

  @override
  String get bookingCancelYes => 'أيوه، إلغي';

  @override
  String get bookingLocked => 'التعديل والإلغاء بيقفلوا قبل الميعاد بساعتين.';

  @override
  String get bookingNeedsReschedule => 'الدكتور مش متاح في الميعاد ده. من فضلك أجّل الحجز.';

  @override
  String get errorTooLate => 'فات وقت التعديل. التعديل والإلغاء بيقفلوا قبل الميعاد بساعتين.';

  @override
  String get errorBookingNotActive => 'الحجز ده اتغيّر قبل كده. اسحب للتحديث.';

  @override
  String get rescheduleTitle => 'تأجيل الحجز';

  @override
  String rescheduleTo(String when) {
    return 'انقل لـ $when';
  }

  @override
  String get reminderTitle => 'تذكير بالميعاد';

  @override
  String reminderBody24(String doctor, String when) {
    return 'ميعادك مع $doctor بعد 24 ساعة ($when).';
  }

  @override
  String reminderBody2(String doctor, String when) {
    return 'ميعادك مع $doctor بعد ساعتين ($when).';
  }

  @override
  String get remindersRationaleTitle => 'تحب نفكّرك بمواعيدك؟';

  @override
  String get remindersRationaleBody =>
      'اسمح بالإشعارات عشان نفكّرك قبل كل ميعاد بـ 24 ساعة وبساعتين. التذكيرات بتتجدول على موبايلك.';

  @override
  String get remindersNotNow => 'مش دلوقتي';

  @override
  String get remindersAllow => 'اسمح';

  @override
  String get todayToday => 'النهارده';

  @override
  String get todayYesterday => 'إمبارح';

  @override
  String get todayTomorrow => 'بكرة';

  @override
  String todayDoctorName(String name) {
    return 'د. $name';
  }

  @override
  String get todayStatToday => 'النهارده';

  @override
  String get todayStatSeen => 'اتكشف';

  @override
  String get todayStatLeft => 'فاضل';

  @override
  String get todayNextPatient => 'المريض الجاي';

  @override
  String get todayVisit => 'زيارة';

  @override
  String get todayViaAssistant => 'عن طريق المساعد';

  @override
  String get todayUndo => 'تراجع';

  @override
  String get todayEmpty => 'مفيش مرضى في اليوم ده.';

  @override
  String get todayNotStarted => 'الزيارة دي لسه ما بدأتش.';

  @override
  String get assistantTitle => 'مساعد موعد';

  @override
  String get assistantSubtitle => 'مابيحجزش غير بعد تأكيدك';

  @override
  String get assistantHello =>
      'أهلًا! قولّي محتاج إيه: تخصص أو دكتور أو يوم، وأنا أدوّرلك على ميعاد فاضي.';

  @override
  String get assistantThinking => 'بدوّر…';

  @override
  String get assistantInputHint => 'اكتب رسالتك…';

  @override
  String get assistantInputLabel => 'الرسالة';

  @override
  String get assistantSend => 'إرسال';

  @override
  String get assistantSuggestion1 => 'عايز دكتور أسنان الخميس بعد العصر';

  @override
  String get assistantSuggestion2 => 'حجزي الجاي إمتى؟';

  @override
  String get assistantSuggestion3 => 'الغي حجزي';

  @override
  String get assistantToolTrace => 'الأدوات اللي استخدمها المساعد';

  @override
  String assistantToolsUsed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'استخدم $count أداة',
      many: 'استخدم $count أداة',
      few: 'استخدم $count أدوات',
      two: 'استخدم أداتين',
      one: 'استخدم أداة',
    );
    return '$_temp0';
  }

  @override
  String get assistantToolsWorking => 'بيدوّر…';

  @override
  String get assistantToolsExpandHint => 'اعرض التفاصيل';

  @override
  String get assistantToolsCollapseHint => 'اخفي التفاصيل';

  @override
  String get assistantCardBook => 'تأكّد الحجز ده؟';

  @override
  String get assistantCardCancel => 'تلغي الحجز ده؟';

  @override
  String get assistantCardReschedule => 'تغيّر ميعاد الحجز ده؟';

  @override
  String get assistantConfirm => 'تأكيد';

  @override
  String get assistantNotNow => 'مش دلوقتي';

  @override
  String get assistantYesCancel => 'أيوه، الغي';

  @override
  String get assistantKeep => 'سيبه';

  @override
  String get assistantBooked => 'اتحجز';

  @override
  String get assistantNotBooked => 'ماتحجزش';

  @override
  String get assistantCancelled => 'اتلغى';

  @override
  String get assistantKept => 'لسه موجود';

  @override
  String get assistantMoved => 'اتغيّر';

  @override
  String get assistantNotMoved => 'ماتغيّرش';

  @override
  String get assistantExpired => 'العرض ده خلص وقته. اطلب من المساعد تاني.';

  @override
  String get assistantClosed => 'الطلب ده اتنفّذ قبل كده.';

  @override
  String get assistantFailed => 'ده منفعش. اطلب من المساعد ميعاد تاني.';

  @override
  String get assistantUnavailable => 'المساعد مش متاح دلوقتي. تقدر تحجز من الرئيسية.';

  @override
  String get assistantTimeout => 'المساعد اتأخر في الرد. جرّب تاني.';

  @override
  String get assistantResumeFailed => 'مقدرناش نحمّل المحادثة اللي فاتت.';

  @override
  String get notificationsTitle => 'الإشعارات';

  @override
  String get notificationsBell => 'الإشعارات';

  @override
  String notificationsBellUnread(int count) {
    return 'الإشعارات، $count غير مقروء';
  }

  @override
  String get notificationsEmptyTitle => 'مفيش جديد';

  @override
  String get notificationsEmptyBody =>
      'لما العيادة تغيّر أو تلغي أي موعد من مواعيدك هتلاقي الخبر هنا.';

  @override
  String get notificationsMarkAll => 'علّم الكل كمقروء';

  @override
  String get notificationsLoadMore => 'عرض المزيد';

  @override
  String get notificationsViewBookings => 'شوف حجوزاتي';

  @override
  String get notificationsMarkFailed => 'معرفناش نحدّث الإشعار. جرّب تاني.';

  @override
  String get notificationsUnreadMark => 'غير مقروء';
}

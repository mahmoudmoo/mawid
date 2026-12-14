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
  String get signOut => 'Sign out';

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

  @override
  String get authSubtitleSignIn => 'Welcome back. Book your doctor in seconds.';

  @override
  String get authSubtitleSignUp => 'Create your account and book your doctor in seconds.';

  @override
  String get continueWithGoogle => 'Continue with Google';

  @override
  String get authOr => 'or';

  @override
  String get demoTitle => 'Try the demo as';

  @override
  String get demoPatient => 'Patient';

  @override
  String get demoDoctor => 'Doctor';

  @override
  String get demoNote => 'No sign-up needed. Sample data, reset every night.';

  @override
  String get assistantDemoLimit =>
      'The demo assistant limit for today is reached. Please try again tomorrow.';

  @override
  String get fieldFullName => 'Full name';

  @override
  String get fieldFullNameHint => 'Youssef Ali';

  @override
  String get fieldEmail => 'Email';

  @override
  String get fieldEmailHint => 'youssef@example.com';

  @override
  String get fieldPassword => 'Password';

  @override
  String get showPassword => 'Show password';

  @override
  String get hidePassword => 'Hide password';

  @override
  String get signInAction => 'Sign in';

  @override
  String get signUpAction => 'Create account';

  @override
  String get switchToSignUp => 'New here? Create an account';

  @override
  String get switchToSignIn => 'Already have an account? Sign in';

  @override
  String get validationNameRequired => 'Enter your full name (at least 2 characters).';

  @override
  String get validationEmailRequired => 'Enter your email.';

  @override
  String get validationEmailInvalid => 'Enter a valid email address.';

  @override
  String get validationPasswordRequired => 'Enter your password.';

  @override
  String get validationPasswordTooShort => 'Use at least 8 characters.';

  @override
  String get errorInvalidCredentials => 'Wrong email or password.';

  @override
  String get errorEmailTaken => 'This email already has an account. Try signing in.';

  @override
  String get errorRateLimited => 'Too many attempts. Wait a minute and try again.';

  @override
  String get errorGoogleFailed => 'Google sign-in didn\'t work. Please try again.';

  @override
  String get errorGoogleEmailUnverified =>
      'Your Google account email isn\'t verified yet. Verify it with Google, then try again.';

  @override
  String get errorGoogleDisabled =>
      'Google sign-in isn\'t available right now. Use your email and password.';

  @override
  String get errorGoogleMisconfigured =>
      'Google didn\'t accept sign-in from this version of the app. Use your email and password for now.';

  @override
  String get errorGoogleInterrupted => 'Google sign-in was interrupted. Please try again.';

  @override
  String errorDetails(String details) {
    return 'Details: $details';
  }

  @override
  String get accountMenuLabel => 'Account menu';

  @override
  String get loadingLabel => 'Loading';

  @override
  String get useWebTitle => 'Use the web dashboard';

  @override
  String get useWebBody => 'Clinic accounts are managed from the web dashboard, not from this app.';

  @override
  String get useWebOpen => 'Open the dashboard';

  @override
  String get useWebOpenFailed => 'Could not open the link. Open the dashboard in your browser.';

  @override
  String get timeOffIntro =>
      'Block hours or a whole day. Patients cannot book them and the assistant will not offer them.';

  @override
  String get timeOffDay => 'Day';

  @override
  String get timeOffFrom => 'From';

  @override
  String get timeOffTo => 'To';

  @override
  String get timeOffReason => 'Reason (optional)';

  @override
  String get timeOffReasonHint => 'e.g. Conference';

  @override
  String get timeOffBlock => 'Block this time';

  @override
  String get timeOffBlocking => 'Blocking…';

  @override
  String get timeOffNotifyInfo =>
      'Patients booked in this time will get a message asking them to reschedule.';

  @override
  String get timeOffEndBeforeStart => 'To must be after From';

  @override
  String timeOffClosedDay(String day) {
    return '$day (closed)';
  }

  @override
  String get timeOffNoOpenDays =>
      'You have no working days yet. Ask the clinic to set your working hours.';

  @override
  String get timeOffBlockedTitle => 'Blocked times';

  @override
  String get timeOffEmpty => 'Nothing is blocked.';

  @override
  String get timeOffUnblock => 'Unblock';

  @override
  String get timeOffUnblockTitle => 'Unblock this time?';

  @override
  String timeOffUnblockBody(String when) {
    return 'Patients will be able to book $when again.';
  }

  @override
  String get timeOffBlocked => 'Time blocked.';

  @override
  String get timeOffUnblocked => 'Time unblocked.';

  @override
  String timeOffAffected(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count booked visits overlap this time and need rescheduling.',
      one: '1 booked visit overlaps this time and needs rescheduling.',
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
  String get timeOffWeekTitle => 'This week';

  @override
  String get timeOffWeekBookings => 'Bookings';

  @override
  String get timeOffWeekAssistant => 'Via assistant';

  @override
  String get timeOffWeekNoShows => 'No-shows';

  @override
  String get timeOffWeekNoData => 'No data yet';

  @override
  String get timeAm => 'AM';

  @override
  String get timePm => 'PM';

  @override
  String get cancel => 'Cancel';

  @override
  String homeGreetingMorning(String name) {
    return 'Good morning, $name';
  }

  @override
  String homeGreetingAfternoon(String name) {
    return 'Good afternoon, $name';
  }

  @override
  String homeGreetingEvening(String name) {
    return 'Good evening, $name';
  }

  @override
  String get homeTitle => 'Who do you want to see?';

  @override
  String get chatBannerTitle => 'Book by chatting';

  @override
  String get chatBannerBody =>
      '“I need a dentist on Thursday after 4” — the assistant does the rest.';

  @override
  String get specialtiesTitle => 'Specialties';

  @override
  String get specialtyAll => 'All';

  @override
  String get doctorsTitle => 'Doctors';

  @override
  String get doctorsEmpty => 'No doctors for this specialty';

  @override
  String doctorSubtitle(String specialty, String fee) {
    return '$specialty · $fee';
  }

  @override
  String feeEgp(int fee) {
    return '$fee EGP';
  }

  @override
  String nextFree(String when) {
    return 'Next free: $when';
  }

  @override
  String get nextFreeNone => 'No free times in the next 2 weeks';

  @override
  String get nextFreeLoading => 'Checking availability…';

  @override
  String ratingSemantics(String rating) {
    return 'Rated $rating out of 5';
  }

  @override
  String get doctorScreenTitle => 'Book a visit';

  @override
  String doctorRatingLine(String rating, int count) {
    return '$rating ★ · $count reviews';
  }

  @override
  String get statFee => 'Fee';

  @override
  String get statVisit => 'Visit';

  @override
  String get statReviews => 'Reviews';

  @override
  String visitMinutes(int minutes) {
    return '$minutes min';
  }

  @override
  String get chooseDay => 'Choose a day';

  @override
  String get chooseTime => 'Choose a time';

  @override
  String get dayClosed => 'Closed';

  @override
  String get timesHelper => 'Crossed-out times are already booked.';

  @override
  String get timesEmptyDay => 'No free times on this day.';

  @override
  String slotTaken(String time) {
    return '$time, already booked';
  }

  @override
  String bookFor(String when) {
    return 'Book for $when';
  }

  @override
  String get bookPickTime => 'Pick a time to continue';

  @override
  String get confirmTitle => 'Confirm booking';

  @override
  String get skeletonLabel => 'Loading';

  @override
  String get confirmRowDoctor => 'Doctor';

  @override
  String get confirmRowSpecialty => 'Specialty';

  @override
  String get confirmRowDay => 'Day';

  @override
  String get confirmRowTime => 'Time';

  @override
  String get confirmRowFee => 'Fee';

  @override
  String get confirmPaymentNote =>
      'Pay at the clinic. Free cancellation up to 2 hours before the visit.';

  @override
  String get confirmAction => 'Confirm';

  @override
  String get confirmChangeTime => 'Change time';

  @override
  String get bookSlotTaken => 'Someone just booked this time. Please pick another.';

  @override
  String get bookTimeUnavailable => 'This time is no longer available. Please pick another.';

  @override
  String get snackBooked => 'Booking confirmed';

  @override
  String get snackCancelled => 'Booking cancelled';

  @override
  String snackMoved(String when) {
    return 'Booking moved to $when';
  }

  @override
  String get bookedTitle => 'Booking confirmed';

  @override
  String get bookedSubtitle => 'We\'ll remind you 24 hours before your visit.';

  @override
  String get bookedSubtitleNoReminders => 'Your booking is saved. You can find it in My bookings.';

  @override
  String get bookedViewBookings => 'View my bookings';

  @override
  String get bookedBackHome => 'Back to home';

  @override
  String get bookingsTitle => 'My bookings';

  @override
  String get bookingsUpcoming => 'Upcoming';

  @override
  String get bookingsPast => 'Past';

  @override
  String get bookingsEmptyTitle => 'No upcoming bookings';

  @override
  String get bookingsEmptyBody => 'Find a doctor and book your first visit.';

  @override
  String get bookingsFindDoctor => 'Find a doctor';

  @override
  String get bookingsReminderNote => 'We\'ll remind you 24 hours before each visit.';

  @override
  String get statusConfirmed => 'Confirmed';

  @override
  String get statusRescheduled => 'Rescheduled';

  @override
  String bookingMovedTo(String when) {
    return 'Moved to $when';
  }

  @override
  String slotCurrent(String time) {
    return '$time, current booking';
  }

  @override
  String get statusCancelled => 'Cancelled';

  @override
  String get statusAttended => 'Attended';

  @override
  String get statusNoShow => 'No-show';

  @override
  String get statusCompleted => 'Completed';

  @override
  String get sourceApp => 'Booked in the app';

  @override
  String get sourceAgent => 'Booked by the assistant';

  @override
  String get sourcePhone => 'Booked by the clinic';

  @override
  String bookingMeta(String source, String code) {
    return '$source · $code';
  }

  @override
  String get bookingReschedule => 'Reschedule';

  @override
  String get bookingCancel => 'Cancel';

  @override
  String get bookingCancelQuestion => 'Cancel this booking?';

  @override
  String get bookingCancelKeep => 'Keep it';

  @override
  String get bookingCancelYes => 'Yes, cancel';

  @override
  String get bookingLocked => 'Changes close 2 hours before the visit.';

  @override
  String get bookingNeedsReschedule => 'The doctor is unavailable at this time. Please reschedule.';

  @override
  String get errorTooLate =>
      'Too late to change this booking. Changes close 2 hours before the visit.';

  @override
  String get errorBookingNotActive => 'This booking was already changed. Pull down to refresh.';

  @override
  String get rescheduleTitle => 'Reschedule';

  @override
  String rescheduleTo(String when) {
    return 'Move to $when';
  }

  @override
  String get reminderTitle => 'Appointment reminder';

  @override
  String reminderBody24(String doctor, String when) {
    return 'Your visit with $doctor is in 24 hours ($when).';
  }

  @override
  String reminderBody2(String doctor, String when) {
    return 'Your visit with $doctor is in 2 hours ($when).';
  }

  @override
  String get remindersRationaleTitle => 'Get appointment reminders?';

  @override
  String get remindersRationaleBody =>
      'Allow notifications so we can remind you 24 hours and 2 hours before each visit. Reminders are scheduled on this phone.';

  @override
  String get remindersNotNow => 'Not now';

  @override
  String get remindersAllow => 'Allow';

  @override
  String get todayToday => 'Today';

  @override
  String get todayYesterday => 'Yesterday';

  @override
  String get todayTomorrow => 'Tomorrow';

  @override
  String todayDoctorName(String name) {
    return 'Dr. $name';
  }

  @override
  String get todayStatToday => 'Today';

  @override
  String get todayStatSeen => 'Seen';

  @override
  String get todayStatLeft => 'Left';

  @override
  String get todayNextPatient => 'Next patient';

  @override
  String get todayVisit => 'Visit';

  @override
  String get todayViaAssistant => 'via assistant';

  @override
  String get todayUndo => 'Undo';

  @override
  String get todayEmpty => 'No patients on this day.';

  @override
  String get todayNotStarted => 'This visit hasn\'t started yet.';

  @override
  String get assistantTitle => 'Mawid assistant';

  @override
  String get assistantSubtitle => 'Books only after you confirm';

  @override
  String get assistantHello =>
      'Hi! Tell me what you need — a specialty, a doctor or a day — and I\'ll find a free time.';

  @override
  String get assistantThinking => 'Checking…';

  @override
  String get assistantInputHint => 'Type your message…';

  @override
  String get assistantInputLabel => 'Message';

  @override
  String get assistantSend => 'Send';

  @override
  String get assistantSuggestion1 => 'I need a dentist on Thursday after 4';

  @override
  String get assistantSuggestion2 => 'When is my next booking?';

  @override
  String get assistantSuggestion3 => 'Cancel my booking';

  @override
  String get assistantToolTrace => 'Tools the assistant used';

  @override
  String assistantToolsUsed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Used $count tools',
      one: 'Used 1 tool',
    );
    return '$_temp0';
  }

  @override
  String get assistantToolsWorking => 'Working…';

  @override
  String get assistantToolsExpandHint => 'Show details';

  @override
  String get assistantToolsCollapseHint => 'Hide details';

  @override
  String get assistantCardBook => 'Confirm this booking?';

  @override
  String get assistantCardCancel => 'Cancel this booking?';

  @override
  String get assistantCardReschedule => 'Move this booking?';

  @override
  String get assistantConfirm => 'Confirm';

  @override
  String get assistantNotNow => 'Not now';

  @override
  String get assistantYesCancel => 'Yes, cancel';

  @override
  String get assistantKeep => 'Keep it';

  @override
  String get assistantBooked => 'Booked';

  @override
  String get assistantNotBooked => 'Not booked';

  @override
  String get assistantCancelled => 'Cancelled';

  @override
  String get assistantKept => 'Kept';

  @override
  String get assistantMoved => 'Moved';

  @override
  String get assistantNotMoved => 'Not moved';

  @override
  String get assistantExpired => 'This offer expired. Ask the assistant again.';

  @override
  String get assistantClosed => 'This request was already handled.';

  @override
  String get assistantFailed => 'This couldn\'t be done. Ask the assistant for another time.';

  @override
  String get assistantUnavailable =>
      'The assistant isn\'t available right now. You can still book from Home.';

  @override
  String get assistantTimeout => 'The assistant took too long to answer. Try again.';

  @override
  String get assistantResumeFailed => 'Couldn\'t load your previous chat.';

  @override
  String get notificationsTitle => 'Notifications';

  @override
  String get notificationsBell => 'Notifications';

  @override
  String notificationsBellUnread(int count) {
    return 'Notifications, $count unread';
  }

  @override
  String get notificationsEmptyTitle => 'You\'re all caught up';

  @override
  String get notificationsEmptyBody =>
      'When the clinic changes or cancels one of your visits, you\'ll see it here.';

  @override
  String get notificationsMarkAll => 'Mark all as read';

  @override
  String get notificationsLoadMore => 'Show more';

  @override
  String get notificationsViewBookings => 'View my bookings';

  @override
  String get notificationsMarkFailed => 'Couldn\'t update the notification. Try again.';

  @override
  String get notificationsUnreadMark => 'Unread';
}

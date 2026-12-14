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

  /// Heading of the one-tap demo sign-in buttons (demo mode only).
  ///
  /// In en, this message translates to:
  /// **'Try the demo as'**
  String get demoTitle;

  /// Demo sign-in button: the sample patient.
  ///
  /// In en, this message translates to:
  /// **'Patient'**
  String get demoPatient;

  /// Demo sign-in button: the sample doctor.
  ///
  /// In en, this message translates to:
  /// **'Doctor'**
  String get demoDoctor;

  /// Caption under the demo buttons.
  ///
  /// In en, this message translates to:
  /// **'No sign-up needed. Sample data, reset every night.'**
  String get demoNote;

  /// Shown in the chat when a demo account used its 30 daily assistant messages.
  ///
  /// In en, this message translates to:
  /// **'The demo assistant limit for today is reached. Please try again tomorrow.'**
  String get assistantDemoLimit;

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

  /// Google refused the app itself (OAuth client, signing key or consent screen mismatch); retrying won't help.
  ///
  /// In en, this message translates to:
  /// **'Google didn\'t accept sign-in from this version of the app. Use your email and password for now.'**
  String get errorGoogleMisconfigured;

  /// Google's sign-in flow was interrupted before it finished.
  ///
  /// In en, this message translates to:
  /// **'Google sign-in was interrupted. Please try again.'**
  String get errorGoogleInterrupted;

  /// Technical line under an error, for support: the raw error code and message.
  ///
  /// In en, this message translates to:
  /// **'Details: {details}'**
  String errorDetails(String details);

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

  /// Intro text on the doctor Time off screen.
  ///
  /// In en, this message translates to:
  /// **'Block hours or a whole day. Patients cannot book them and the assistant will not offer them.'**
  String get timeOffIntro;

  /// Label of the day picker.
  ///
  /// In en, this message translates to:
  /// **'Day'**
  String get timeOffDay;

  /// Label of the start-time picker.
  ///
  /// In en, this message translates to:
  /// **'From'**
  String get timeOffFrom;

  /// Label of the end-time picker.
  ///
  /// In en, this message translates to:
  /// **'To'**
  String get timeOffTo;

  /// Label of the optional reason field.
  ///
  /// In en, this message translates to:
  /// **'Reason (optional)'**
  String get timeOffReason;

  /// Placeholder of the reason field.
  ///
  /// In en, this message translates to:
  /// **'e.g. Conference'**
  String get timeOffReasonHint;

  /// Button that blocks the chosen period.
  ///
  /// In en, this message translates to:
  /// **'Block this time'**
  String get timeOffBlock;

  /// Button label while the block request is running.
  ///
  /// In en, this message translates to:
  /// **'Blocking…'**
  String get timeOffBlocking;

  /// Info text under the block button.
  ///
  /// In en, this message translates to:
  /// **'Patients booked in this time will get a message asking them to reschedule.'**
  String get timeOffNotifyInfo;

  /// Validation error when the end time is not after the start time.
  ///
  /// In en, this message translates to:
  /// **'To must be after From'**
  String get timeOffEndBeforeStart;

  /// A day the doctor does not work, shown disabled in the day picker.
  ///
  /// In en, this message translates to:
  /// **'{day} (closed)'**
  String timeOffClosedDay(String day);

  /// Shown when the doctor has no working hours, so nothing can be blocked.
  ///
  /// In en, this message translates to:
  /// **'You have no working days yet. Ask the clinic to set your working hours.'**
  String get timeOffNoOpenDays;

  /// Heading of the list of blocked periods.
  ///
  /// In en, this message translates to:
  /// **'Blocked times'**
  String get timeOffBlockedTitle;

  /// Shown when the doctor has no blocked times.
  ///
  /// In en, this message translates to:
  /// **'Nothing is blocked.'**
  String get timeOffEmpty;

  /// Button that removes a blocked period.
  ///
  /// In en, this message translates to:
  /// **'Unblock'**
  String get timeOffUnblock;

  /// Title of the confirm dialog.
  ///
  /// In en, this message translates to:
  /// **'Unblock this time?'**
  String get timeOffUnblockTitle;

  /// Body of the confirm dialog.
  ///
  /// In en, this message translates to:
  /// **'Patients will be able to book {when} again.'**
  String timeOffUnblockBody(String when);

  /// Snackbar after blocking.
  ///
  /// In en, this message translates to:
  /// **'Time blocked.'**
  String get timeOffBlocked;

  /// Snackbar after unblocking.
  ///
  /// In en, this message translates to:
  /// **'Time unblocked.'**
  String get timeOffUnblocked;

  /// Snackbar shown when the new block overlaps confirmed bookings.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 booked visit overlaps this time and needs rescheduling.} other{{count} booked visits overlap this time and need rescheduling.}}'**
  String timeOffAffected(int count);

  /// A blocked period on one day: date, then start and end time.
  ///
  /// In en, this message translates to:
  /// **'{date} · {from} – {to}'**
  String timeOffWhen(String date, String from, String to);

  /// A blocked period over several days: start and end with their dates.
  ///
  /// In en, this message translates to:
  /// **'{from} – {to}'**
  String timeOffWhenSpan(String from, String to);

  /// A date followed by a time of day.
  ///
  /// In en, this message translates to:
  /// **'{date} {time}'**
  String timeOffDateTime(String date, String time);

  /// Title of the weekly summary card.
  ///
  /// In en, this message translates to:
  /// **'This week'**
  String get timeOffWeekTitle;

  /// Weekly summary: number of bookings.
  ///
  /// In en, this message translates to:
  /// **'Bookings'**
  String get timeOffWeekBookings;

  /// Weekly summary: bookings made through the assistant.
  ///
  /// In en, this message translates to:
  /// **'Via assistant'**
  String get timeOffWeekAssistant;

  /// Weekly summary: share of no-shows.
  ///
  /// In en, this message translates to:
  /// **'No-shows'**
  String get timeOffWeekNoShows;

  /// Screen-reader text for the dash shown when the weekly no-show share has no data.
  ///
  /// In en, this message translates to:
  /// **'No data yet'**
  String get timeOffWeekNoData;

  /// Suffix of a morning time on a 12-hour clock.
  ///
  /// In en, this message translates to:
  /// **'AM'**
  String get timeAm;

  /// Suffix of an afternoon time on a 12-hour clock.
  ///
  /// In en, this message translates to:
  /// **'PM'**
  String get timePm;

  /// Dismisses a dialog without doing anything.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get cancel;

  /// Home greeting before noon.
  ///
  /// In en, this message translates to:
  /// **'Good morning, {name}'**
  String homeGreetingMorning(String name);

  /// Home greeting from noon to 6 PM.
  ///
  /// In en, this message translates to:
  /// **'Good afternoon, {name}'**
  String homeGreetingAfternoon(String name);

  /// Home greeting after 6 PM.
  ///
  /// In en, this message translates to:
  /// **'Good evening, {name}'**
  String homeGreetingEvening(String name);

  /// Headline of the patient Home screen.
  ///
  /// In en, this message translates to:
  /// **'Who do you want to see?'**
  String get homeTitle;

  /// Title of the banner that opens the assistant.
  ///
  /// In en, this message translates to:
  /// **'Book by chatting'**
  String get chatBannerTitle;

  /// Subtitle of the assistant banner.
  ///
  /// In en, this message translates to:
  /// **'“I need a dentist on Thursday after 4” — the assistant does the rest.'**
  String get chatBannerBody;

  /// Section title above the specialty chips.
  ///
  /// In en, this message translates to:
  /// **'Specialties'**
  String get specialtiesTitle;

  /// Specialty chip that shows every doctor.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get specialtyAll;

  /// Section title above the doctor cards.
  ///
  /// In en, this message translates to:
  /// **'Doctors'**
  String get doctorsTitle;

  /// Empty state of the doctor list.
  ///
  /// In en, this message translates to:
  /// **'No doctors for this specialty'**
  String get doctorsEmpty;

  /// Doctor card line: specialty and fee.
  ///
  /// In en, this message translates to:
  /// **'{specialty} · {fee}'**
  String doctorSubtitle(String specialty, String fee);

  /// A consultation fee in Egyptian pounds.
  ///
  /// In en, this message translates to:
  /// **'{fee} EGP'**
  String feeEgp(int fee);

  /// Earliest free time on a doctor card.
  ///
  /// In en, this message translates to:
  /// **'Next free: {when}'**
  String nextFree(String when);

  /// Shown when a doctor has no free slot soon.
  ///
  /// In en, this message translates to:
  /// **'No free times in the next 2 weeks'**
  String get nextFreeNone;

  /// Screen-reader text while the next free time loads.
  ///
  /// In en, this message translates to:
  /// **'Checking availability…'**
  String get nextFreeLoading;

  /// Screen-reader label of a rating.
  ///
  /// In en, this message translates to:
  /// **'Rated {rating} out of 5'**
  String ratingSemantics(String rating);

  /// App bar title of the doctor profile.
  ///
  /// In en, this message translates to:
  /// **'Book a visit'**
  String get doctorScreenTitle;

  /// Rating and number of reviews under the doctor name.
  ///
  /// In en, this message translates to:
  /// **'{rating} ★ · {count} reviews'**
  String doctorRatingLine(String rating, int count);

  /// Label of the fee tile.
  ///
  /// In en, this message translates to:
  /// **'Fee'**
  String get statFee;

  /// Label of the visit-length tile.
  ///
  /// In en, this message translates to:
  /// **'Visit'**
  String get statVisit;

  /// Label of the reviews-count tile.
  ///
  /// In en, this message translates to:
  /// **'Reviews'**
  String get statReviews;

  /// Visit length in minutes.
  ///
  /// In en, this message translates to:
  /// **'{minutes} min'**
  String visitMinutes(int minutes);

  /// Section title above the day chips.
  ///
  /// In en, this message translates to:
  /// **'Choose a day'**
  String get chooseDay;

  /// Section title above the time grid.
  ///
  /// In en, this message translates to:
  /// **'Choose a time'**
  String get chooseTime;

  /// Under a day chip when the doctor does not work that day.
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get dayClosed;

  /// Helper text under the time grid.
  ///
  /// In en, this message translates to:
  /// **'Crossed-out times are already booked.'**
  String get timesHelper;

  /// Shown when the picked day has no slots left.
  ///
  /// In en, this message translates to:
  /// **'No free times on this day.'**
  String get timesEmptyDay;

  /// Screen-reader label of a taken slot.
  ///
  /// In en, this message translates to:
  /// **'{time}, already booked'**
  String slotTaken(String time);

  /// Sticky button once a time is picked.
  ///
  /// In en, this message translates to:
  /// **'Book for {when}'**
  String bookFor(String when);

  /// Sticky button before a time is picked.
  ///
  /// In en, this message translates to:
  /// **'Pick a time to continue'**
  String get bookPickTime;

  /// Title of the confirmation screen.
  ///
  /// In en, this message translates to:
  /// **'Confirm booking'**
  String get confirmTitle;

  /// Screen-reader label of loading placeholders.
  ///
  /// In en, this message translates to:
  /// **'Loading'**
  String get skeletonLabel;

  /// Confirm screen row label.
  ///
  /// In en, this message translates to:
  /// **'Doctor'**
  String get confirmRowDoctor;

  /// Confirm screen row label.
  ///
  /// In en, this message translates to:
  /// **'Specialty'**
  String get confirmRowSpecialty;

  /// Confirm screen row label.
  ///
  /// In en, this message translates to:
  /// **'Day'**
  String get confirmRowDay;

  /// Confirm screen row label.
  ///
  /// In en, this message translates to:
  /// **'Time'**
  String get confirmRowTime;

  /// Confirm screen row label.
  ///
  /// In en, this message translates to:
  /// **'Fee'**
  String get confirmRowFee;

  /// Note under the confirm summary.
  ///
  /// In en, this message translates to:
  /// **'Pay at the clinic. Free cancellation up to 2 hours before the visit.'**
  String get confirmPaymentNote;

  /// Primary button of the confirm screen.
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get confirmAction;

  /// Secondary button of the confirm screen.
  ///
  /// In en, this message translates to:
  /// **'Change time'**
  String get confirmChangeTime;

  /// Shown when the API answers SLOT_TAKEN.
  ///
  /// In en, this message translates to:
  /// **'Someone just booked this time. Please pick another.'**
  String get bookSlotTaken;

  /// Shown when the time is outside the doctor hours or too soon.
  ///
  /// In en, this message translates to:
  /// **'This time is no longer available. Please pick another.'**
  String get bookTimeUnavailable;

  /// Snackbar after booking.
  ///
  /// In en, this message translates to:
  /// **'Booking confirmed'**
  String get snackBooked;

  /// Snackbar after cancelling.
  ///
  /// In en, this message translates to:
  /// **'Booking cancelled'**
  String get snackCancelled;

  /// Snackbar after rescheduling.
  ///
  /// In en, this message translates to:
  /// **'Booking moved to {when}'**
  String snackMoved(String when);

  /// Success screen heading.
  ///
  /// In en, this message translates to:
  /// **'Booking confirmed'**
  String get bookedTitle;

  /// Success screen text on devices that schedule reminders.
  ///
  /// In en, this message translates to:
  /// **'We\'ll remind you 24 hours before your visit.'**
  String get bookedSubtitle;

  /// Success screen text where reminders are not available (web).
  ///
  /// In en, this message translates to:
  /// **'Your booking is saved. You can find it in My bookings.'**
  String get bookedSubtitleNoReminders;

  /// Success screen button.
  ///
  /// In en, this message translates to:
  /// **'View my bookings'**
  String get bookedViewBookings;

  /// Success screen button.
  ///
  /// In en, this message translates to:
  /// **'Back to home'**
  String get bookedBackHome;

  /// Heading of the bookings tab.
  ///
  /// In en, this message translates to:
  /// **'My bookings'**
  String get bookingsTitle;

  /// Section heading.
  ///
  /// In en, this message translates to:
  /// **'Upcoming'**
  String get bookingsUpcoming;

  /// Section heading.
  ///
  /// In en, this message translates to:
  /// **'Past'**
  String get bookingsPast;

  /// Empty state heading.
  ///
  /// In en, this message translates to:
  /// **'No upcoming bookings'**
  String get bookingsEmptyTitle;

  /// Empty state text.
  ///
  /// In en, this message translates to:
  /// **'Find a doctor and book your first visit.'**
  String get bookingsEmptyBody;

  /// Empty state button.
  ///
  /// In en, this message translates to:
  /// **'Find a doctor'**
  String get bookingsFindDoctor;

  /// Footer note of the bookings tab.
  ///
  /// In en, this message translates to:
  /// **'We\'ll remind you 24 hours before each visit.'**
  String get bookingsReminderNote;

  /// Booking status pill.
  ///
  /// In en, this message translates to:
  /// **'Confirmed'**
  String get statusConfirmed;

  /// Pill of a booking the patient moved to another time (instead of Cancelled).
  ///
  /// In en, this message translates to:
  /// **'Rescheduled'**
  String get statusRescheduled;

  /// Past booking card line naming the time a rescheduled booking was moved to.
  ///
  /// In en, this message translates to:
  /// **'Moved to {when}'**
  String bookingMovedTo(String when);

  /// Screen-reader label of the slot that holds the booking being rescheduled.
  ///
  /// In en, this message translates to:
  /// **'{time}, current booking'**
  String slotCurrent(String time);

  /// Booking status pill.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get statusCancelled;

  /// Booking status pill.
  ///
  /// In en, this message translates to:
  /// **'Attended'**
  String get statusAttended;

  /// Booking status pill.
  ///
  /// In en, this message translates to:
  /// **'No-show'**
  String get statusNoShow;

  /// Booking status pill.
  ///
  /// In en, this message translates to:
  /// **'Completed'**
  String get statusCompleted;

  /// Where the booking was made.
  ///
  /// In en, this message translates to:
  /// **'Booked in the app'**
  String get sourceApp;

  /// Where the booking was made.
  ///
  /// In en, this message translates to:
  /// **'Booked by the assistant'**
  String get sourceAgent;

  /// Where the booking was made.
  ///
  /// In en, this message translates to:
  /// **'Booked by the clinic'**
  String get sourcePhone;

  /// Booking card line: source and booking code.
  ///
  /// In en, this message translates to:
  /// **'{source} · {code}'**
  String bookingMeta(String source, String code);

  /// Booking card button.
  ///
  /// In en, this message translates to:
  /// **'Reschedule'**
  String get bookingReschedule;

  /// Booking card button.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get bookingCancel;

  /// Inline confirmation.
  ///
  /// In en, this message translates to:
  /// **'Cancel this booking?'**
  String get bookingCancelQuestion;

  /// Inline confirmation: do not cancel.
  ///
  /// In en, this message translates to:
  /// **'Keep it'**
  String get bookingCancelKeep;

  /// Inline confirmation: cancel.
  ///
  /// In en, this message translates to:
  /// **'Yes, cancel'**
  String get bookingCancelYes;

  /// Why cancel and reschedule are disabled.
  ///
  /// In en, this message translates to:
  /// **'Changes close 2 hours before the visit.'**
  String get bookingLocked;

  /// Warning when time off overlaps the booking.
  ///
  /// In en, this message translates to:
  /// **'The doctor is unavailable at this time. Please reschedule.'**
  String get bookingNeedsReschedule;

  /// Error: inside the cancel window.
  ///
  /// In en, this message translates to:
  /// **'Too late to change this booking. Changes close 2 hours before the visit.'**
  String get errorTooLate;

  /// Error: booking is no longer confirmed.
  ///
  /// In en, this message translates to:
  /// **'This booking was already changed. Pull down to refresh.'**
  String get errorBookingNotActive;

  /// Title of the doctor profile in reschedule mode.
  ///
  /// In en, this message translates to:
  /// **'Reschedule'**
  String get rescheduleTitle;

  /// Sticky button in reschedule mode.
  ///
  /// In en, this message translates to:
  /// **'Move to {when}'**
  String rescheduleTo(String when);

  /// Title of the reminder notification.
  ///
  /// In en, this message translates to:
  /// **'Appointment reminder'**
  String get reminderTitle;

  /// 24-hour reminder text.
  ///
  /// In en, this message translates to:
  /// **'Your visit with {doctor} is in 24 hours ({when}).'**
  String reminderBody24(String doctor, String when);

  /// 2-hour reminder text.
  ///
  /// In en, this message translates to:
  /// **'Your visit with {doctor} is in 2 hours ({when}).'**
  String reminderBody2(String doctor, String when);

  /// Permission rationale title.
  ///
  /// In en, this message translates to:
  /// **'Get appointment reminders?'**
  String get remindersRationaleTitle;

  /// Permission rationale text.
  ///
  /// In en, this message translates to:
  /// **'Allow notifications so we can remind you 24 hours and 2 hours before each visit. Reminders are scheduled on this phone.'**
  String get remindersRationaleBody;

  /// Permission rationale: decline.
  ///
  /// In en, this message translates to:
  /// **'Not now'**
  String get remindersNotNow;

  /// Permission rationale: accept.
  ///
  /// In en, this message translates to:
  /// **'Allow'**
  String get remindersAllow;

  /// Doctor Today: day switcher and header suffix for the current day.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get todayToday;

  /// Doctor Today: day switcher and header suffix.
  ///
  /// In en, this message translates to:
  /// **'Yesterday'**
  String get todayYesterday;

  /// Doctor Today: day switcher and header suffix.
  ///
  /// In en, this message translates to:
  /// **'Tomorrow'**
  String get todayTomorrow;

  /// Doctor Today header: the signed-in doctor.
  ///
  /// In en, this message translates to:
  /// **'Dr. {name}'**
  String todayDoctorName(String name);

  /// Doctor Today stat tile: visits on the day.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get todayStatToday;

  /// Doctor Today stat tile: visits marked attended.
  ///
  /// In en, this message translates to:
  /// **'Seen'**
  String get todayStatSeen;

  /// Doctor Today stat tile: visits not marked yet.
  ///
  /// In en, this message translates to:
  /// **'Left'**
  String get todayStatLeft;

  /// Doctor Today: label of the next-patient card.
  ///
  /// In en, this message translates to:
  /// **'Next patient'**
  String get todayNextPatient;

  /// Doctor Today: placeholder for the reason of a visit.
  ///
  /// In en, this message translates to:
  /// **'Visit'**
  String get todayVisit;

  /// Doctor Today: badge on visits booked by the AI assistant.
  ///
  /// In en, this message translates to:
  /// **'via assistant'**
  String get todayViaAssistant;

  /// Doctor Today: puts an attended or no-show visit back to confirmed.
  ///
  /// In en, this message translates to:
  /// **'Undo'**
  String get todayUndo;

  /// Doctor Today: empty list.
  ///
  /// In en, this message translates to:
  /// **'No patients on this day.'**
  String get todayEmpty;

  /// Doctor Today snackbar: the server refused marking a future visit.
  ///
  /// In en, this message translates to:
  /// **'This visit hasn\'t started yet.'**
  String get todayNotStarted;

  /// Assistant tab header title.
  ///
  /// In en, this message translates to:
  /// **'Mawid assistant'**
  String get assistantTitle;

  /// Assistant header subtitle: it never books on its own.
  ///
  /// In en, this message translates to:
  /// **'Books only after you confirm'**
  String get assistantSubtitle;

  /// Welcome bubble at the top of the chat.
  ///
  /// In en, this message translates to:
  /// **'Hi! Tell me what you need — a specialty, a doctor or a day — and I\'ll find a free time.'**
  String get assistantHello;

  /// Shown while the assistant is preparing its answer.
  ///
  /// In en, this message translates to:
  /// **'Checking…'**
  String get assistantThinking;

  /// Placeholder of the chat input.
  ///
  /// In en, this message translates to:
  /// **'Type your message…'**
  String get assistantInputHint;

  /// Accessible label of the chat input.
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get assistantInputLabel;

  /// Accessible label of the send button.
  ///
  /// In en, this message translates to:
  /// **'Send'**
  String get assistantSend;

  /// Suggested prompt: book a visit.
  ///
  /// In en, this message translates to:
  /// **'I need a dentist on Thursday after 4'**
  String get assistantSuggestion1;

  /// Suggested prompt: ask about bookings.
  ///
  /// In en, this message translates to:
  /// **'When is my next booking?'**
  String get assistantSuggestion2;

  /// Suggested prompt: cancel a visit.
  ///
  /// In en, this message translates to:
  /// **'Cancel my booking'**
  String get assistantSuggestion3;

  /// Accessible label of the tool-call trace box.
  ///
  /// In en, this message translates to:
  /// **'Tools the assistant used'**
  String get assistantToolTrace;

  /// Collapsed summary line of the assistant's tool trace.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Used 1 tool} other{Used {count} tools}}'**
  String assistantToolsUsed(int count);

  /// Summary line of the tool trace while the answer is still streaming.
  ///
  /// In en, this message translates to:
  /// **'Working…'**
  String get assistantToolsWorking;

  /// Accessibility hint of the collapsed tool trace.
  ///
  /// In en, this message translates to:
  /// **'Show details'**
  String get assistantToolsExpandHint;

  /// Accessibility hint of the expanded tool trace.
  ///
  /// In en, this message translates to:
  /// **'Hide details'**
  String get assistantToolsCollapseHint;

  /// Confirm card title for a new booking.
  ///
  /// In en, this message translates to:
  /// **'Confirm this booking?'**
  String get assistantCardBook;

  /// Confirm card title for cancelling a visit.
  ///
  /// In en, this message translates to:
  /// **'Cancel this booking?'**
  String get assistantCardCancel;

  /// Confirm card title for moving a visit to a new time.
  ///
  /// In en, this message translates to:
  /// **'Move this booking?'**
  String get assistantCardReschedule;

  /// Confirm card: carry out the booking or move.
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get assistantConfirm;

  /// Confirm card: decline the booking or move.
  ///
  /// In en, this message translates to:
  /// **'Not now'**
  String get assistantNotNow;

  /// Cancel card: cancel the visit.
  ///
  /// In en, this message translates to:
  /// **'Yes, cancel'**
  String get assistantYesCancel;

  /// Cancel card: keep the visit.
  ///
  /// In en, this message translates to:
  /// **'Keep it'**
  String get assistantKeep;

  /// Pill on a confirmed booking card.
  ///
  /// In en, this message translates to:
  /// **'Booked'**
  String get assistantBooked;

  /// Pill on a declined booking card.
  ///
  /// In en, this message translates to:
  /// **'Not booked'**
  String get assistantNotBooked;

  /// Pill on a confirmed cancel card.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get assistantCancelled;

  /// Pill on a declined cancel card.
  ///
  /// In en, this message translates to:
  /// **'Kept'**
  String get assistantKept;

  /// Pill on a confirmed reschedule card.
  ///
  /// In en, this message translates to:
  /// **'Moved'**
  String get assistantMoved;

  /// Pill on a declined reschedule card.
  ///
  /// In en, this message translates to:
  /// **'Not moved'**
  String get assistantNotMoved;

  /// Confirm card: not confirmed within 10 minutes.
  ///
  /// In en, this message translates to:
  /// **'This offer expired. Ask the assistant again.'**
  String get assistantExpired;

  /// Confirm card: already confirmed or declined elsewhere.
  ///
  /// In en, this message translates to:
  /// **'This request was already handled.'**
  String get assistantClosed;

  /// Confirm card: the API refused it for good.
  ///
  /// In en, this message translates to:
  /// **'This couldn\'t be done. Ask the assistant for another time.'**
  String get assistantFailed;

  /// The AI assistant is not configured or failed.
  ///
  /// In en, this message translates to:
  /// **'The assistant isn\'t available right now. You can still book from Home.'**
  String get assistantUnavailable;

  /// The AI assistant timed out.
  ///
  /// In en, this message translates to:
  /// **'The assistant took too long to answer. Try again.'**
  String get assistantTimeout;

  /// Loading the last conversation failed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load your previous chat.'**
  String get assistantResumeFailed;

  /// The notifications screen title.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get notificationsTitle;

  /// Accessibility label of the bell button with nothing unread.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get notificationsBell;

  /// Accessibility label of the bell with unread notifications.
  ///
  /// In en, this message translates to:
  /// **'Notifications, {count} unread'**
  String notificationsBellUnread(int count);

  /// Empty notifications list.
  ///
  /// In en, this message translates to:
  /// **'You\'re all caught up'**
  String get notificationsEmptyTitle;

  /// When the clinic changes or cancels one of your visits, you'll see it here.
  ///
  /// In en, this message translates to:
  /// **'When the clinic changes or cancels one of your visits, you\'ll see it here.'**
  String get notificationsEmptyBody;

  /// Button that marks every notification read.
  ///
  /// In en, this message translates to:
  /// **'Mark all as read'**
  String get notificationsMarkAll;

  /// Loads the next page of notifications.
  ///
  /// In en, this message translates to:
  /// **'Show more'**
  String get notificationsLoadMore;

  /// Action on a notification about a cancelled visit.
  ///
  /// In en, this message translates to:
  /// **'View my bookings'**
  String get notificationsViewBookings;

  /// Marking read failed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t update the notification. Try again.'**
  String get notificationsMarkFailed;

  /// Accessibility label of the unread dot.
  ///
  /// In en, this message translates to:
  /// **'Unread'**
  String get notificationsUnreadMark;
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

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/app.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/core/reminders/reminder_providers.dart';
import 'package:mawid/core/storage/secure_store.dart';
import 'package:mawid/features/assistant/data/dio_agent_repository.dart';
import 'package:mawid/features/auth/data/dio_auth_repository.dart';
import 'package:mawid/features/auth/data/google_auth_client.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mawid/features/booking/data/dio_bookings_repository.dart';
import 'package:mawid/features/doctor/data/dio_doctor_bookings_repository.dart';
import 'package:mawid/features/doctor/data/dio_time_off_repository.dart';
import 'package:mawid/features/doctor/data/dio_week_stats_repository.dart';
import 'package:mawid/features/doctors/data/dio_doctors_repository.dart';
import 'package:mawid/features/notifications/data/dio_notifications_repository.dart';
import 'package:mawid/features/notifications/presentation/notification_providers.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fake_agent_repository.dart';
import 'fakes.dart';

/// Builds the provider overrides every widget test needs: in-memory preferences and a fake
/// device locale (so a test can pretend to run on an Arabic phone).
Future<List<Override>> baseOverrides({
  Locale deviceLocale = const Locale('en'),
  Map<String, Object> preferences = const {},
  FakeAuthRepository? auth,
  GoogleAuthClient? google,
  SecureStore? store,
}) async {
  SharedPreferences.setMockInitialValues(preferences);
  final prefs = await SharedPreferences.getInstance();
  return [
    // Tests never touch the network or the real keystore.
    authRepositoryProvider.overrideWithValue(auth ?? FakeAuthRepository()),
    // Google is never contacted: an enabled, tap-style (Android) fake unless a test says otherwise.
    googleAuthClientProvider.overrideWithValue(google ?? FakeGoogleAuthClient()),
    timeOffRepositoryProvider.overrideWithValue(FakeTimeOffRepository()),
    weekStatsRepositoryProvider.overrideWithValue(FakeWeekStatsRepository()),
    doctorBookingsRepositoryProvider.overrideWithValue(FakeDoctorBookingsRepository()),
    doctorsRepositoryProvider.overrideWithValue(FakeDoctorsRepository()),
    availabilityRepositoryProvider.overrideWithValue(FakeAvailabilityRepository()),
    bookingsRepositoryProvider.overrideWithValue(FakeBookingsRepository()),
    agentRepositoryProvider.overrideWithValue(FakeAgentRepository()),
    notificationsRepositoryProvider.overrideWithValue(FakeNotificationsRepository()),
    // A periodic timer would outlive the widget test; the poll is tested on its own.
    notificationPollingEnabledProvider.overrideWithValue(false),
    // Never the real plugin: reminders are exercised through a recording fake.
    localNotificationsProvider.overrideWithValue(FakeLocalNotifications(isSupported: false)),
    clockProvider.overrideWithValue(() => testNow),
    // 7 PM: the Home greeting is "Good evening" regardless of when the suite runs.
    nowProvider.overrideWithValue(DateTime(2026, 12, 10, 19)),
    secureStoreProvider.overrideWithValue(store ?? MemorySecureStore()),
    sharedPreferencesProvider.overrideWithValue(prefs),
    deviceLocalesProvider.overrideWithValue([deviceLocale]),
  ];
}

extension PumpApp on WidgetTester {
  /// Pumps the full app (router, theme, localization) and returns its provider container.
  ///
  /// [settle] false takes a single frame instead of waiting for animations to finish.
  ///
  /// [signInAs] starts the app with a stored session for that role (as after a relaunch), so
  /// the router restores it and lands on the role's home.
  Future<ProviderContainer> pumpMawidApp({
    Locale deviceLocale = const Locale('en'),
    Map<String, Object> preferences = const {},
    List<Override> overrides = const [],
    UserRole? signInAs,
    String? doctorId,
    String? fullName,
    FakeAuthRepository? auth,
    GoogleAuthClient? google,
    MemorySecureStore? store,
    bool settle = true,
  }) async {
    final repository = auth ?? FakeAuthRepository();
    final keystore = store ?? MemorySecureStore();
    if (signInAs != null) {
      keystore.values[refreshTokenKey] = 'stored-refresh';
      repository.refreshResult = makeSession(
        role: signInAs,
        doctorId: doctorId,
        fullName: fullName ?? 'Youssef Ali',
      );
    }
    final container = ProviderContainer(
      overrides: [
        ...await baseOverrides(
          deviceLocale: deviceLocale,
          preferences: preferences,
          auth: repository,
          google: google,
          store: keystore,
        ),
        ...overrides,
      ],
    );
    addTearDown(container.dispose);
    await pumpWidget(UncontrolledProviderScope(container: container, child: const MawidApp()));
    // A screen with an endless animation (the splash spinner) never settles.
    if (settle) {
      await pumpAndSettle();
    } else {
      await pump();
    }
    return container;
  }

  /// Pumps a single [child] inside a localized `MaterialApp` for [locale].
  Future<void> pumpLocalized(
    Widget child, {
    Locale locale = const Locale('en'),
    List<Override> overrides = const [],
  }) async {
    await pumpWidget(
      ProviderScope(
        overrides: [...await baseOverrides(deviceLocale: locale), ...overrides],
        child: MaterialApp(
          locale: locale,
          supportedLocales: supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: buildAppTheme(locale),
          home: child,
        ),
      ),
    );
  }
}

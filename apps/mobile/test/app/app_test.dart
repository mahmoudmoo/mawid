import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/router.dart';
import 'package:mawid/app/tab_shell.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/health/data/dio_health_repository.dart';
import 'package:mawid/features/health/domain/health_repository.dart';
import 'package:mawid/features/health/domain/health_response.dart';

import '../helpers/pump_app.dart';

class _FakeHealthRepository implements HealthRepository {
  @override
  Future<HealthResponse> fetch() async =>
      const HealthResponse(status: 'ok', version: 'test-sha', uptime: 42);
}

const _enSubtitle = 'Welcome back. Book your doctor in seconds.';
const _arSubtitle = 'أهلاً بيك تاني. احجز دكتورك في ثواني.';

TextDirection _directionOf(WidgetTester tester, Finder finder) =>
    Directionality.of(tester.element(finder));

void main() {
  group('boot', () {
    testWidgets('English device boots in English, left-to-right', (tester) async {
      await tester.pumpMawidApp();

      expect(find.text(_enSubtitle), findsOneWidget);
      expect(_directionOf(tester, find.text(_enSubtitle)), TextDirection.ltr);
    });

    testWidgets('Arabic device boots in Arabic, right-to-left', (tester) async {
      await tester.pumpMawidApp(deviceLocale: const Locale('ar', 'EG'));

      expect(find.text(_arSubtitle), findsOneWidget);
      expect(_directionOf(tester, find.text(_arSubtitle)), TextDirection.rtl);
    });

    testWidgets('a saved language wins over the device language', (tester) async {
      await tester.pumpMawidApp(
        deviceLocale: const Locale('fr'),
        preferences: {localePreferenceKey: 'ar'},
      );

      expect(find.text(_arSubtitle), findsOneWidget);
    });
  });

  group('patient shell', () {
    testWidgets('renders Home · Assistant · Bookings and switches tabs', (tester) async {
      await tester.pumpMawidApp(signInAs: UserRole.patient);

      expect(find.byType(TabShell), findsOneWidget);
      for (final label in ['Home', 'Assistant', 'Bookings']) {
        expect(find.descendant(of: find.byType(Row), matching: find.text(label)), findsWidgets);
      }

      await tester.tap(find.text('Bookings').last);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'My bookings'), findsOneWidget);

      await tester.tap(find.text('Assistant').last);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Assistant'), findsOneWidget);
    });

    testWidgets('Arabic mirrors the tab order (first tab on the right)', (tester) async {
      await tester.pumpMawidApp(deviceLocale: const Locale('ar'), signInAs: UserRole.patient);

      final home = tester.getCenter(find.text('الرئيسية').last);
      final bookings = tester.getCenter(find.text('حجوزاتي').last);
      expect(home.dx, greaterThan(bookings.dx));
      expect(_directionOf(tester, find.byType(TabShell)), TextDirection.rtl);
    });

    testWidgets('sign out returns to the login screen', (tester) async {
      await tester.pumpMawidApp(signInAs: UserRole.patient);

      await tester.tap(find.byKey(const Key('avatar-menu')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('sign-out')));
      await tester.pumpAndSettle();

      expect(find.text(_enSubtitle), findsOneWidget);
    });
  });

  group('doctor shell', () {
    testWidgets('renders Today · Time off and switches tabs', (tester) async {
      await tester.pumpMawidApp(signInAs: UserRole.doctor);

      expect(find.widgetWithText(AppBar, 'Today'), findsOneWidget);
      expect(find.text('Time off'), findsOneWidget);

      await tester.tap(find.text('Time off'));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Time off'), findsOneWidget);

      // Re-tapping the active tab keeps it selected.
      await tester.tap(find.text('Time off').last);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Time off'), findsOneWidget);
    });

    testWidgets('renders in Arabic, right-to-left', (tester) async {
      await tester.pumpMawidApp(deviceLocale: const Locale('ar'), signInAs: UserRole.doctor);

      expect(find.widgetWithText(AppBar, 'النهارده'), findsOneWidget);
      final today = tester.getCenter(find.text('النهارده').last);
      final timeOff = tester.getCenter(find.text('الإجازات'));
      expect(today.dx, greaterThan(timeOff.dx));
    });
  });

  testWidgets('language switch rebuilds the app in the other language and persists it', (
    tester,
  ) async {
    final container = await tester.pumpMawidApp();

    await tester.tap(find.byKey(const Key('language-switch')));
    await tester.pumpAndSettle();

    expect(find.text(_arSubtitle), findsOneWidget);
    expect(_directionOf(tester, find.text(_arSubtitle)), TextDirection.rtl);
    expect(container.read(sharedPreferencesProvider).getString(localePreferenceKey), 'ar');

    await tester.tap(find.byKey(const Key('language-switch')));
    await tester.pumpAndSettle();
    expect(find.text(_enSubtitle), findsOneWidget);
  });

  testWidgets('debug API status opens on top of the shell with a back button', (tester) async {
    await tester.pumpMawidApp(
      signInAs: UserRole.patient,
      overrides: [healthRepositoryProvider.overrideWithValue(_FakeHealthRepository())],
    );

    await tester.scrollUntilVisible(
      find.byKey(const Key('open-api-status')),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.byKey(const Key('open-api-status')));
    await tester.pumpAndSettle();
    expect(find.text('The API is up'), findsOneWidget);
    expect(find.text('Version: test-sha'), findsOneWidget);

    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    // Back on Home, still scrolled to where the link was.
    expect(find.byKey(const Key('open-api-status')), findsOneWidget);
  });

  testWidgets('debug routes are not registered when disabled (release builds)', (tester) async {
    final container = await tester.pumpMawidApp(
      overrides: [includeDebugRoutesProvider.overrideWithValue(false)],
    );

    container.read(routerProvider).go('/debug/health');
    await tester.pumpAndSettle();

    expect(find.text('API status'), findsNothing);
  });
}

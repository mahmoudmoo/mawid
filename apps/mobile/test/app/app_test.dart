import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/router.dart';
import 'package:mawid/app/tab_shell.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/features/health/data/dio_health_repository.dart';
import 'package:mawid/features/health/domain/health_repository.dart';
import 'package:mawid/features/health/domain/health_response.dart';

import '../helpers/pump_app.dart';

class _FakeHealthRepository implements HealthRepository {
  @override
  Future<HealthResponse> fetch() async =>
      const HealthResponse(status: 'ok', version: 'test-sha', uptime: 42);
}

TextDirection _directionOf(WidgetTester tester, Finder finder) =>
    Directionality.of(tester.element(finder));

void main() {
  group('boot', () {
    testWidgets('English device boots in English, left-to-right', (tester) async {
      await tester.pumpMawidApp();

      expect(find.text('Welcome to Mawid'), findsOneWidget);
      expect(_directionOf(tester, find.text('Welcome to Mawid')), TextDirection.ltr);
    });

    testWidgets('Arabic device boots in Arabic, right-to-left', (tester) async {
      await tester.pumpMawidApp(deviceLocale: const Locale('ar', 'EG'));

      expect(find.text('أهلاً بيك في موعد'), findsOneWidget);
      expect(_directionOf(tester, find.text('أهلاً بيك في موعد')), TextDirection.rtl);
    });

    testWidgets('a saved language wins over the device language', (tester) async {
      await tester.pumpMawidApp(
        deviceLocale: const Locale('fr'),
        preferences: {localePreferenceKey: 'ar'},
      );

      expect(find.text('أهلاً بيك في موعد'), findsOneWidget);
    });
  });

  group('patient shell', () {
    testWidgets('renders Home · Assistant · Bookings and switches tabs', (tester) async {
      await tester.pumpMawidApp();
      await tester.tap(find.byKey(const Key('preview-patient')));
      await tester.pumpAndSettle();

      expect(find.byType(TabShell), findsOneWidget);
      for (final label in ['Home', 'Assistant', 'Bookings']) {
        expect(find.descendant(of: find.byType(Row), matching: find.text(label)), findsWidgets);
      }

      await tester.tap(find.text('Bookings').last);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Bookings'), findsOneWidget);

      await tester.tap(find.text('Assistant').last);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Assistant'), findsOneWidget);
    });

    testWidgets('Arabic mirrors the tab order (first tab on the right)', (tester) async {
      await tester.pumpMawidApp(deviceLocale: const Locale('ar'));
      await tester.tap(find.byKey(const Key('preview-patient')));
      await tester.pumpAndSettle();

      final home = tester.getCenter(find.text('الرئيسية').last);
      final bookings = tester.getCenter(find.text('حجوزاتي').last);
      expect(home.dx, greaterThan(bookings.dx));
      expect(_directionOf(tester, find.byType(TabShell)), TextDirection.rtl);
    });

    testWidgets('sign out returns to the login screen', (tester) async {
      await tester.pumpMawidApp();
      await tester.tap(find.byKey(const Key('preview-patient')));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('sign-out')));
      await tester.pumpAndSettle();

      expect(find.text('Welcome to Mawid'), findsOneWidget);
    });
  });

  group('doctor shell', () {
    testWidgets('renders Today · Time off and switches tabs', (tester) async {
      await tester.pumpMawidApp();
      await tester.tap(find.byKey(const Key('preview-doctor')));
      await tester.pumpAndSettle();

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
      await tester.pumpMawidApp(deviceLocale: const Locale('ar'));
      await tester.tap(find.byKey(const Key('preview-doctor')));
      await tester.pumpAndSettle();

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

    expect(find.text('أهلاً بيك في موعد'), findsOneWidget);
    expect(_directionOf(tester, find.text('أهلاً بيك في موعد')), TextDirection.rtl);
    expect(container.read(sharedPreferencesProvider).getString(localePreferenceKey), 'ar');

    await tester.tap(find.byKey(const Key('language-switch')));
    await tester.pumpAndSettle();
    expect(find.text('Welcome to Mawid'), findsOneWidget);
  });

  testWidgets('debug API status opens on top of the shell with a back button', (tester) async {
    await tester.pumpMawidApp(
      overrides: [healthRepositoryProvider.overrideWithValue(_FakeHealthRepository())],
    );
    await tester.tap(find.byKey(const Key('preview-patient')));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('open-api-status')));
    await tester.pumpAndSettle();
    expect(find.text('The API is up'), findsOneWidget);
    expect(find.text('Version: test-sha'), findsOneWidget);

    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(AppBar, 'Home'), findsOneWidget);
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

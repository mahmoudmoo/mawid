import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/app.dart';
import 'package:mawid/app/router.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/core/storage/secure_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../test/helpers/memory_secure_store.dart';

/// Launches the real [MawidApp] for a journey. Everything is real (router, theme, Dio talking to
/// the API at `API_URL`) except three things a test must control: the device language, the
/// preferences store and the keystore, which start empty so journeys never see each other's state.
///
/// `API_URL` is injected with `--dart-define` by `pnpm mobile:integration`; the app reads it
/// through [Env.apiUrl], exactly like a production build.
class TestApp {
  TestApp._(this.tester, this.container);

  final WidgetTester tester;

  /// The app's provider container, for reading real providers (e.g. repositories) in assertions.
  final ProviderContainer container;

  /// Base URL of the API under test, as the app sees it.
  static String get apiUrl => Env.apiUrl;

  static Future<TestApp> launch(
    WidgetTester tester, {
    Locale deviceLocale = const Locale('en'),
    Map<String, Object> preferences = const {},
    SecureStore? store,
  }) async {
    SharedPreferences.setMockInitialValues(preferences);
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        // The browser keystore would leak a session from one journey into the next. Pass the
        // same [store] to two launches to simulate closing and reopening the app.
        secureStoreProvider.overrideWithValue(store ?? MemorySecureStore()),
        deviceLocalesProvider.overrideWithValue([deviceLocale]),
        // Release-like web builds hide the debug routes; journeys may still open them.
        includeDebugRoutesProvider.overrideWithValue(true),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const MawidApp()),
    );
    await tester.pumpAndSettle();
    return TestApp._(tester, container);
  }

  /// Navigates the real router, as a deep link would.
  Future<void> go(String location) async {
    container.read(routerProvider).go(location);
    await tester.pumpAndSettle();
  }
}

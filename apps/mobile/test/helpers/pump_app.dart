import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/app.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Builds the provider overrides every widget test needs: in-memory preferences and a fake
/// device locale (so a test can pretend to run on an Arabic phone).
Future<List<Override>> baseOverrides({
  Locale deviceLocale = const Locale('en'),
  Map<String, Object> preferences = const {},
}) async {
  SharedPreferences.setMockInitialValues(preferences);
  final prefs = await SharedPreferences.getInstance();
  return [
    sharedPreferencesProvider.overrideWithValue(prefs),
    deviceLocalesProvider.overrideWithValue([deviceLocale]),
  ];
}

extension PumpApp on WidgetTester {
  /// Pumps the full app (router, theme, localization) and returns its provider container.
  Future<ProviderContainer> pumpMawidApp({
    Locale deviceLocale = const Locale('en'),
    Map<String, Object> preferences = const {},
    List<Override> overrides = const [],
  }) async {
    final container = ProviderContainer(
      overrides: [
        ...await baseOverrides(deviceLocale: deviceLocale, preferences: preferences),
        ...overrides,
      ],
    );
    addTearDown(container.dispose);
    await pumpWidget(UncontrolledProviderScope(container: container, child: const MawidApp()));
    await pumpAndSettle();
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

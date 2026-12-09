import 'dart:ui';

import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:shared_preferences/shared_preferences.dart';

part 'locale_controller.g.dart';

/// Locales the app ships ARB files for. Arabic first: it is the primary market.
const supportedLocales = [Locale('ar'), Locale('en')];

/// `shared_preferences` key holding the language the user picked in the app.
const localePreferenceKey = 'app.locale';

/// The opened preferences store. Overridden in `main()` (and in tests) because opening it is
/// async and every read after that should be synchronous.
final sharedPreferencesProvider = Provider<SharedPreferences>(
  (ref) => throw UnimplementedError('Override sharedPreferencesProvider in main()'),
);

/// The device's preferred locales, injectable so tests can pretend to be an Arabic phone.
final deviceLocalesProvider = Provider<List<Locale>>((ref) => PlatformDispatcher.instance.locales);

/// Picks the starting language: the user's saved choice, else Arabic when the device's
/// preferred language is Arabic, else English.
Locale resolveInitialLocale({required String? saved, required List<Locale> deviceLocales}) {
  for (final locale in supportedLocales) {
    if (locale.languageCode == saved) return locale;
  }
  final preferred = deviceLocales.isEmpty ? null : deviceLocales.first;
  return preferred?.languageCode == 'ar' ? const Locale('ar') : const Locale('en');
}

/// Current app language. Changing it rebuilds `MaterialApp` (direction flips to RTL for Arabic)
/// and persists the choice so the next launch starts in the same language.
@Riverpod(keepAlive: true)
class LocaleController extends _$LocaleController {
  @override
  Locale build() => resolveInitialLocale(
    saved: ref.watch(sharedPreferencesProvider).getString(localePreferenceKey),
    deviceLocales: ref.watch(deviceLocalesProvider),
  );

  /// Switches to [locale] and remembers it.
  Future<void> setLocale(Locale locale) async {
    state = locale;
    await ref.read(sharedPreferencesProvider).setString(localePreferenceKey, locale.languageCode);
  }

  /// Flips between Arabic and English (the in-app language switch).
  Future<void> toggle() =>
      setLocale(state.languageCode == 'ar' ? const Locale('en') : const Locale('ar'));
}

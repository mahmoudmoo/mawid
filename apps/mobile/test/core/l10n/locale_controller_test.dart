import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/l10n/locale_controller.dart';

import '../../helpers/pump_app.dart';

void main() {
  group('resolveInitialLocale', () {
    test('saved choice wins', () {
      expect(
        resolveInitialLocale(saved: 'en', deviceLocales: const [Locale('ar')]),
        const Locale('en'),
      );
    });

    test('Arabic device defaults to Arabic', () {
      expect(
        resolveInitialLocale(saved: null, deviceLocales: const [Locale('ar', 'EG')]),
        const Locale('ar'),
      );
    });

    test('any other device language, or none, defaults to English', () {
      expect(
        resolveInitialLocale(saved: null, deviceLocales: const [Locale('fr')]),
        const Locale('en'),
      );
      expect(resolveInitialLocale(saved: null, deviceLocales: const []), const Locale('en'));
    });

    test('an unsupported saved value is ignored', () {
      expect(
        resolveInitialLocale(saved: 'de', deviceLocales: const [Locale('ar')]),
        const Locale('ar'),
      );
    });
  });

  group('LocaleController', () {
    Future<ProviderContainer> container({Map<String, Object> prefs = const {}}) async {
      final c = ProviderContainer(overrides: await baseOverrides(preferences: prefs));
      addTearDown(c.dispose);
      return c;
    }

    test('starts from the saved preference', () async {
      final c = await container(prefs: {localePreferenceKey: 'ar'});
      expect(c.read(localeControllerProvider), const Locale('ar'));
    });

    test('setLocale updates state and persists', () async {
      final c = await container();
      await c.read(localeControllerProvider.notifier).setLocale(const Locale('ar'));

      expect(c.read(localeControllerProvider), const Locale('ar'));
      expect(c.read(sharedPreferencesProvider).getString(localePreferenceKey), 'ar');
    });

    test('toggle flips between Arabic and English', () async {
      final c = await container();
      final notifier = c.read(localeControllerProvider.notifier);

      await notifier.toggle();
      expect(c.read(localeControllerProvider), const Locale('ar'));
      await notifier.toggle();
      expect(c.read(localeControllerProvider), const Locale('en'));
    });
  });

  test('sharedPreferencesProvider must be overridden', () {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    expect(() => c.read(sharedPreferencesProvider), throwsA(anything));
  });

  test('deviceLocalesProvider reads the platform locales by default', () {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    expect(c.read(deviceLocalesProvider), isA<List<Locale>>());
  });
}

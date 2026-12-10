import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/use_web_screen.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../../../helpers/pump_app.dart';

void main() {
  for (final locale in const [Locale('en'), Locale('ar', 'EG')]) {
    final l10n = lookupAppLocalizations(locale);

    group('use-the-web-dashboard screen (${locale.languageCode})', () {
      testWidgets('explains and opens the dashboard link', (tester) async {
        final opened = <Uri>[];
        await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.clinicAdmin,
          overrides: [
            urlOpenerProvider.overrideWithValue((url) async {
              opened.add(url);
              return true;
            }),
          ],
        );

        expect(find.text(l10n.useWebTitle), findsOneWidget);
        expect(find.text(l10n.useWebBody), findsOneWidget);

        await tester.tap(find.byKey(const Key('open-dashboard')));
        await tester.pumpAndSettle();

        expect(opened, [Uri.parse(Env.dashboardUrl)]);
        expect(find.text(l10n.useWebOpenFailed), findsNothing);
      });

      testWidgets('says so when the link cannot be opened', (tester) async {
        await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.clinicAdmin,
          overrides: [urlOpenerProvider.overrideWithValue((_) async => false)],
        );

        await tester.tap(find.byKey(const Key('open-dashboard')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.useWebOpenFailed), findsOneWidget);
      });

      testWidgets('an admin can sign out from here', (tester) async {
        await tester.pumpMawidApp(deviceLocale: locale, signInAs: UserRole.clinicAdmin);

        await tester.tap(find.byKey(const Key('avatar-menu')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('sign-out')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.authSubtitleSignIn), findsOneWidget);
      });
    });
  }
}

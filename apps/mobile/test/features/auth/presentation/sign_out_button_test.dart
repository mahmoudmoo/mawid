import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/auth/presentation/sign_out_button.dart';

import '../../../helpers/pump_app.dart';

void main() {
  for (final (locale, flipped) in [(const Locale('en'), false), (const Locale('ar'), true)]) {
    testWidgets('[${locale.languageCode}] the sign-out arrow follows the reading direction', (
      tester,
    ) async {
      await tester.pumpLocalized(const Scaffold(body: SignOutButton()), locale: locale);

      final flip = tester.widget<Transform>(
        find.descendant(of: find.byType(SignOutButton), matching: find.byType(Transform)),
      );
      expect(flip.transform.storage[0], flipped ? -1 : 1);
      expect(find.byTooltip(locale.languageCode == 'ar' ? 'خروج' : 'Sign out'), findsOneWidget);
    });
  }
}

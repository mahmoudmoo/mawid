import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../support/pump_until.dart';

/// Page object for the signed-in app shells (patient tabs, doctor tabs, avatar menu).
class ShellRobot {
  ShellRobot(this.tester, this.locale);

  final WidgetTester tester;
  final Locale locale;

  AppLocalizations get _l10n => lookupAppLocalizations(locale);

  Future<void> _expectScreen(String title) async {
    await pumpUntilFound(tester, find.widgetWithText(AppBar, title));
    await tester.pumpAndSettle();
  }

  /// Patient experience: Home · Assistant · Bookings.
  Future<void> expectPatientHome() async {
    await pumpUntilFound(tester, find.text(_l10n.homeTitle));
    await tester.pumpAndSettle();
    for (final tab in [_l10n.tabAssistant, _l10n.tabBookings]) {
      expect(find.text(tab), findsOneWidget);
    }
  }

  /// Doctor experience: Today · Time off.
  Future<void> expectDoctorToday() async {
    await _expectScreen(_l10n.tabToday);
    expect(find.text(_l10n.tabTimeOff), findsOneWidget);
  }

  Future<void> signOut() async {
    await tester.tap(find.byKey(const Key('avatar-menu')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('sign-out')));
    await tester.pumpAndSettle();
  }
}

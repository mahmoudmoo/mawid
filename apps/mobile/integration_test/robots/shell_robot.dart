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

  /// Patient experience: Home · Assistant · Bookings.
  Future<void> expectPatientHome() async {
    await pumpUntilFound(tester, find.text(_l10n.homeTitle));
    // Wait for the doctor list and every "next free" line, so no request is still in flight
    // when the journey ends.
    await pumpUntilGone(tester, find.byKey(const Key('doctors-loading')));
    await pumpUntilGone(tester, find.byKey(const Key('next-free-loading')));
    await tester.pumpAndSettle();
    for (final tab in [_l10n.tabAssistant, _l10n.tabBookings]) {
      expect(find.text(tab), findsOneWidget);
    }
  }

  /// Back to the Home tab, with its doctor list loaded.
  Future<void> goHome() async {
    await tester.tap(find.text(_l10n.tabHome));
    await tester.pumpAndSettle();
    await pumpUntilFound(tester, find.text(_l10n.homeTitle));
    await pumpUntilGone(tester, find.byKey(const Key('doctors-loading')));
    await tester.pumpAndSettle();
  }

  /// Doctor experience: Today · Time off.
  Future<void> expectDoctorToday() async {
    await pumpUntilFound(tester, find.byKey(const Key('today-header')));
    // Let the day's list arrive, so no request is still in flight when the journey ends.
    await pumpUntilGone(tester, find.byKey(const Key('today-loading')));
    await tester.pumpAndSettle();
    expect(find.text(_l10n.tabTimeOff), findsOneWidget);
  }

  Future<void> signOut() async {
    await tester.tap(find.byKey(const Key('avatar-menu')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('sign-out')));
    await tester.pumpAndSettle();
  }
}

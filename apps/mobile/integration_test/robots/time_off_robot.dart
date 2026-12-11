import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../support/pump_until.dart';

/// Page object for the doctor's Time off tab.
class TimeOffRobot {
  TimeOffRobot(this.tester, this.locale);

  final WidgetTester tester;
  final Locale locale;

  AppLocalizations get _l10n => lookupAppLocalizations(locale);

  /// Opens the tab and waits for the real API to deliver the days.
  Future<void> open() async {
    await tester.tap(find.text(_l10n.tabTimeOff));
    await pumpUntilFound(tester, find.byKey(const Key('time-off-block')));
    await tester.pumpAndSettle();
  }

  /// Picks a day two or three days from now (never a Friday, when the seeded doctor is off), so
  /// the block is always in the future whatever time of day the journey runs.
  Future<void> pickLaterDay() async {
    var date = DateTime.now().toUtc().add(const Duration(days: 2));
    if (date.weekday == DateTime.friday) date = date.add(const Duration(days: 1));
    final key = 'time-off-day-${date.year}-${_two(date.month)}-${_two(date.day)}';
    await tester.tap(find.byKey(const Key('time-off-day')));
    await tester.pumpAndSettle();
    // The button keeps an offstage copy of every item; the open menu's copy is the last one.
    await tester.tap(find.byKey(Key(key)).last);
    await tester.pumpAndSettle();
  }

  static String _two(int value) => value.toString().padLeft(2, '0');

  /// Blocks the chosen day at the preselected hours, with [reason], and waits for the list.
  Future<void> block({required String reason}) async {
    await tester.enterText(find.byKey(const Key('time-off-reason')), reason);
    await tester.ensureVisible(find.byKey(const Key('time-off-block')));
    await tester.tap(find.byKey(const Key('time-off-block')));
    await tester.pump();
    await pumpUntilFound(tester, find.text(reason));
    await tester.pumpAndSettle();
  }

  void expectListed(String reason) => expect(find.text(reason), findsOneWidget);

  /// Unblocks the entry showing [reason], through the confirm dialog.
  Future<void> unblock({required String reason}) async {
    final tile = find.ancestor(of: find.text(reason), matching: find.byType(Card));
    final button = find.descendant(of: tile, matching: find.byType(OutlinedButton));
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('unblock-confirm')));
    await tester.pump();
    await pumpUntilFound(tester, find.text(_l10n.timeOffUnblocked));
    await tester.pumpAndSettle();
  }

  void expectNotListed(String reason) => expect(find.text(reason), findsNothing);
}

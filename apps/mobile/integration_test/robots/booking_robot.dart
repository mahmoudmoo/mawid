import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../support/pump_until.dart';

/// Page object for the patient's Home and the doctor profile (slot picker).
class BookingRobot {
  BookingRobot(this.tester, this.locale);

  final WidgetTester tester;
  final Locale locale;

  AppLocalizations get _l10n => lookupAppLocalizations(locale);

  /// Taps the specialty chip named [name] and waits for the filtered list.
  Future<void> filterBySpecialty(String name) async {
    final chip = find.widgetWithText(ChoiceChip, name);
    await pumpUntilFound(tester, chip);
    await tester.tap(chip);
    await tester.pumpAndSettle();
  }

  /// Opens the doctor card showing [doctorName] and waits for the profile to load its slots.
  Future<void> openDoctor(String doctorName) async {
    final card = find.widgetWithText(InkWell, doctorName);
    await pumpUntilFound(tester, card);
    await tester.tap(card.first);
    await pumpUntilFound(tester, find.byKey(const Key('doctor-name')));
    await pumpUntilFound(tester, _freeSlots);
    await tester.pumpAndSettle();
  }

  static final Finder _freeSlots = find.byWidgetPredicate((widget) {
    final key = widget.key;
    return widget is InkWell &&
        key is ValueKey<String> &&
        key.value.startsWith('slot-') &&
        widget.onTap != null;
  });

  /// Picks the first bookable slot and returns its label (`Thu 10 Dec · 4:00 PM`).
  Future<String> pickFirstFreeSlot() async {
    final slot = _freeSlots.first;
    final startsAt = (tester.widget<InkWell>(slot).key! as ValueKey<String>).value.substring(
      'slot-'.length,
    );
    await tester.tap(slot);
    await tester.pumpAndSettle();
    final label = _l10n.whenLabel(WallTime.parse(startsAt));
    expect(find.text(_l10n.bookFor(label)), findsOneWidget);
    return label;
  }

  Future<void> book() async {
    await tester.tap(find.byKey(const Key('book-button')));
    await tester.pumpAndSettle();
  }

  /// The confirm route is showing for the slot labelled [label].
  void expectConfirm(String label) {
    expect(find.text(_l10n.confirmTitle), findsOneWidget);
    expect(
      find.byWidgetPredicate(
        (widget) =>
            widget is Text &&
            widget.key == const Key('confirm-placeholder') &&
            (widget.data ?? '').contains(label),
      ),
      findsOneWidget,
    );
  }
}

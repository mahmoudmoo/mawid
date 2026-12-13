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

  static final Finder _openDays = find.byWidgetPredicate((widget) {
    final key = widget.key;
    return widget is InkWell &&
        key is ValueKey<String> &&
        key.value.startsWith('day-') &&
        widget.onTap != null;
  });

  /// Picks the first free slot of the [index]-th open day chip (0 = first bookable day) and
  /// returns its `startsAt`. Journeys that cancel afterwards use a later day so the visit is
  /// never inside the 2-hour window, whatever time the suite runs.
  Future<String> pickFreeSlotOnOpenDay(int index) async {
    final chip = _openDays.at(index);
    await tester.ensureVisible(chip);
    await tester.tap(chip);
    await tester.pumpAndSettle();
    final slot = _freeSlots.first;
    final startsAt = (tester.widget<InkWell>(slot).key! as ValueKey<String>).value.substring(
      'slot-'.length,
    );
    await tester.tap(slot);
    await tester.pumpAndSettle();
    return startsAt;
  }

  /// In reschedule mode the picker opens on the booking's own day: its current time is on screen,
  /// marked and not pickable (it would not be there if the picker had opened on another day).
  void expectOpenedOnDayOf(String startsAt) {
    final current = find.byKey(ValueKey<String>('slot-$startsAt'));
    expect(current, findsOneWidget);
    expect(tester.widget<InkWell>(current).onTap, isNull);
  }

  /// Picks the first free slot of the day the picker is showing, without touching the day chips,
  /// and returns its `startsAt`.
  Future<String> pickFreeSlotOnShownDay() async {
    final slot = _freeSlots.first;
    final startsAt = (tester.widget<InkWell>(slot).key! as ValueKey<String>).value.substring(
      'slot-'.length,
    );
    await tester.tap(slot);
    await tester.pumpAndSettle();
    return startsAt;
  }

  /// The confirm screen is showing for the slot at [startsAt].
  void expectConfirm(String startsAt) {
    expect(find.text(_l10n.confirmTitle), findsOneWidget);
    expect(find.text(_l10n.confirmPaymentNote), findsOneWidget);
    expect(
      tester.widget<Text>(find.byKey(const Key('confirm-time'))).data,
      _l10n.clock(WallTime.parse(startsAt).minutes),
    );
  }

  /// Taps Confirm and waits for the success screen; returns the booking code it shows.
  Future<String> confirm() async {
    await tester.tap(find.byKey(const Key('confirm-button')));
    await pumpUntilFound(tester, find.byKey(const Key('booked-title')));
    await tester.pumpAndSettle();
    return tester.widget<Text>(find.byKey(const Key('booked-code'))).data!;
  }
}

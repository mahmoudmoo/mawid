import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/data/dio_doctor_bookings_repository.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';
import 'package:mawid/features/doctor/presentation/today_providers.dart';

import '../support/pump_until.dart';

/// Page object for the doctor's Today tab.
class TodayRobot {
  TodayRobot(this.tester, this.container);

  final WidgetTester tester;
  final ProviderContainer container;

  /// The visits of day [offset] as the API has them (read the way the app reads them), and the
  /// device time they are judged against.
  Future<List<DoctorBooking>> visitsOf(int offset) => container
      .read(doctorBookingsRepositoryProvider)
      .forDay(date: offset == 0 ? null : dateForOffset(DateTime.now(), offset));

  /// Shows [offset] (-1 yesterday, 0 today) and waits until its list has settled.
  Future<void> showDay(int offset) async {
    if (offset != 0) {
      await tester.tap(find.byKey(Key('day-$offset')));
      await tester.pump();
    }
    await pumpUntilGone(tester, find.byKey(const Key('today-loading')));
    await tester.pumpAndSettle();
  }

  /// The first visit of the day that has started and can be marked, or `null`.
  DoctorBooking? firstMarkable(List<DoctorBooking> visits) {
    final now = DateTime.now();
    for (final visit in visits) {
      if (visit.hasStarted(now) &&
          (visit.status == BookingStatus.confirmed ||
              visit.status == BookingStatus.attended ||
              visit.status == BookingStatus.noShow)) {
        return visit;
      }
    }
    return null;
  }

  /// Waits until the tiles read [stats].
  Future<void> expectStats(DayStats stats) async {
    for (final (key, value) in [
      ('stat-total', stats.total),
      ('stat-seen', stats.seen),
      ('stat-left', stats.left),
    ]) {
      await pumpUntilFound(
        tester,
        find.descendant(of: find.byKey(Key(key)), matching: find.text('$value')),
      );
    }
    await tester.pumpAndSettle();
  }

  /// Taps the action for [status] on [visit] (Attended, No-show, or Undo for confirmed) and
  /// waits for the card to show the result.
  Future<void> mark(DoctorBooking visit, BookingStatus status) async {
    final key = switch (status) {
      BookingStatus.attended => 'attended-${visit.id}',
      BookingStatus.noShow => 'no-show-${visit.id}',
      _ => 'undo-${visit.id}',
    };
    final button = find.byKey(Key(key));
    await tester.scrollUntilVisible(
      button,
      200,
      scrollable: find.descendant(
        of: find.byKey(const Key('today-list')),
        matching: find.byType(Scrollable),
      ),
    );
    await tester.tap(button);
    await tester.pump();
    final result =
        status == BookingStatus.confirmed
            ? find.byKey(Key('attended-${visit.id}'))
            : find.byKey(Key('undo-${visit.id}'));
    await pumpUntilFound(tester, result);
    await tester.pumpAndSettle();
  }
}

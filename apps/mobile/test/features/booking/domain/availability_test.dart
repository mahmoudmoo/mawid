import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/booking/domain/availability.dart';

import '../../../helpers/fakes.dart';

void main() {
  test('nextFree skips closed days and taken slots', () {
    final availability = defaultAvailability(bookedDays: 1);

    // Day 1 (the 10th) is fully booked, the 11th is closed: first free is the 12th at 4:00 PM.
    expect(availability.nextFree?.day.date, '2026-12-12');
    expect(availability.nextFree?.slot.time.minutes, 16 * 60);
    expect(availability.firstBookableDay?.date, '2026-12-12');
  });

  test('nextFree is null when nothing is free', () {
    const closedWeek = DoctorAvailability(
      days: [AvailabilityDay(date: '2026-12-11', closed: true, slots: [])],
    );

    expect(closedWeek.nextFree, isNull);
    expect(closedWeek.firstBookableDay, isNull);
    expect(closedWeek.dayOf('2026-12-11')?.closed, isTrue);
    expect(closedWeek.dayOf('2026-12-12'), isNull);
  });
}

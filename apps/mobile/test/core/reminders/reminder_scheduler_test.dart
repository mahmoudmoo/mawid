import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/reminders/local_notifications.dart';
import 'package:mawid/core/reminders/reminder_scheduler.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';

import '../../helpers/fakes.dart';

void main() {
  final l10n = AppLocalizationsEn();
  late FakeLocalNotifications notifications;
  late ReminderScheduler scheduler;

  setUp(() {
    notifications = FakeLocalNotifications();
    scheduler = ReminderScheduler(notifications);
  });

  // 2026-12-12 14:30 UTC.
  final booking = makeBooking();

  test('schedules a reminder 24 hours and 2 hours before each confirmed booking', () async {
    await scheduler.sync([booking], l10n: l10n, now: testNow);

    final times = notifications.scheduled.values.map((r) => r.when).toList()..sort();
    expect(times, [DateTime.utc(2026, 12, 11, 14, 30), DateTime.utc(2026, 12, 12, 12, 30)]);
    final bodies = notifications.scheduled.values.map((r) => r.body).toList();
    expect(bodies, contains(contains('in 24 hours')));
    expect(bodies, contains(contains('in 2 hours')));
    expect(bodies.first, contains('Dr. Ahmed Samir'));
    expect(notifications.scheduled.values.first.title, l10n.reminderTitle);
  });

  test('skips reminders already in the past and bookings that are not confirmed', () async {
    // 20 hours before the visit: the 24 h reminder is gone, the 2 h one is still ahead.
    await scheduler.sync([booking], l10n: l10n, now: DateTime.utc(2026, 12, 11, 18, 30));
    expect(notifications.scheduled.values.single.body, contains('in 2 hours'));

    notifications.scheduled.clear();
    await scheduler.sync(
      [makeBooking(id: 'b2', status: BookingStatus.cancelled)],
      l10n: l10n,
      now: testNow,
    );
    expect(notifications.scheduled, isEmpty);
  });

  test('a second sync with nothing changed schedules and cancels nothing', () async {
    await scheduler.sync([booking], l10n: l10n, now: testNow);
    notifications.scheduleCalls.clear();

    await scheduler.sync([booking], l10n: l10n, now: testNow);

    expect(notifications.scheduleCalls, isEmpty);
    expect(notifications.cancelCalls, isEmpty);
  });

  test('cancelling a booking removes its reminders and keeps the others', () async {
    final other = makeBooking(id: 'b2', startsAt: '2026-12-14T10:00:00+02:00');
    await scheduler.sync([booking, other], l10n: l10n, now: testNow);
    expect(notifications.scheduled, hasLength(4));

    await scheduler.sync([other], l10n: l10n, now: testNow);

    expect(notifications.scheduled, hasLength(2));
    expect(notifications.cancelCalls, hasLength(2));
    expect(notifications.scheduled.values.every((r) => r.payload.startsWith('b2|')), isTrue);
  });

  test('a moved booking is scheduled again at the new time', () async {
    await scheduler.sync([booking], l10n: l10n, now: testNow);
    notifications.scheduleCalls.clear();

    await scheduler.sync(
      [makeBooking(startsAt: '2026-12-13T10:00:00+02:00')],
      l10n: l10n,
      now: testNow,
    );

    expect(notifications.scheduleCalls, hasLength(2));
    final times = notifications.scheduled.values.map((r) => r.when).toList()..sort();
    expect(times, [DateTime.utc(2026, 12, 12, 8), DateTime.utc(2026, 12, 13, 6)]);
  });

  test('a language change rewrites the pending text', () async {
    await scheduler.sync([booking], l10n: l10n, now: testNow);
    notifications.scheduleCalls.clear();

    await scheduler.sync([booking], l10n: AppLocalizationsAr(), now: testNow);

    expect(notifications.scheduleCalls, hasLength(2));
    expect(notifications.scheduled.values.first.title, AppLocalizationsAr().reminderTitle);
    expect(notifications.scheduled.values.first.body, contains('د. أحمد سمير'));
  });

  test('cancelAll clears every pending reminder', () async {
    await scheduler.sync([booking], l10n: l10n, now: testNow);

    await scheduler.cancelAll();

    expect(notifications.scheduled, isEmpty);
  });

  test('reminder ids are stable, distinct per lead and fit 31 bits', () {
    const day = Duration(hours: 24);
    const short = Duration(hours: 2);
    expect(reminderId('b1', day), reminderId('b1', day));
    expect(reminderId('b1', day), isNot(reminderId('b1', short)));
    expect(reminderId('b1', day), isNot(reminderId('b2', day)));
    expect(reminderId('cmabc123456789', day), lessThan(0x80000000));
  });

  test('requestPermission and isSupported come from the platform', () async {
    expect(scheduler.isSupported, isTrue);
    expect(await scheduler.requestPermission(), isTrue);
    expect(notifications.permissionRequests, 1);
  });

  test('a failing sync does not block the next one', () async {
    final failing = _ThrowingOnce();
    final flaky = ReminderScheduler(failing);

    await expectLater(flaky.sync([booking], l10n: l10n, now: testNow), throwsStateError);
    await flaky.sync([booking], l10n: l10n, now: testNow);

    expect(failing.scheduled, hasLength(2));
  });
}

class _ThrowingOnce extends FakeLocalNotifications {
  bool _thrown = false;

  @override
  Future<List<PendingReminder>> pending() async {
    if (!_thrown) {
      _thrown = true;
      throw StateError('plugin unavailable');
    }
    return super.pending();
  }
}

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/data/dio_doctor_bookings_repository.dart';
import 'package:mawid/features/doctor/presentation/today_providers.dart';

import '../../../helpers/fakes.dart';

void main() {
  late FakeDoctorBookingsRepository repository;
  late ProviderContainer container;

  ProviderContainer makeContainer() {
    final c = ProviderContainer(
      overrides: [
        doctorBookingsRepositoryProvider.overrideWithValue(repository),
        clockProvider.overrideWithValue(() => DateTime(2026, 12, 10, 19)),
      ],
    );
    addTearDown(c.dispose);
    // Auto-disposed providers need a listener to keep their state between reads.
    c.listen(dayScheduleProvider(0), (_, _) {});
    return c;
  }

  setUp(() {
    repository = FakeDoctorBookingsRepository(
      today: [
        makeVisit(id: 'late', startsAt: '2026-12-10T17:30:00+02:00'),
        makeVisit(id: 'early', startsAt: '2026-12-10T16:00:00+02:00'),
      ],
    );
    container = makeContainer();
  });

  List<BookingStatus> statuses() =>
      container.read(dayScheduleProvider(0)).requireValue.map((b) => b.status).toList();

  test('dateForOffset steps over month and year ends', () {
    expect(dateForOffset(DateTime(2026, 12, 31), 1), '2027-01-01');
    expect(dateForOffset(DateTime(2026, 3), -1), '2026-02-28');
    expect(dateForOffset(DateTime(2026, 12, 10), 0), '2026-12-10');
  });

  test('loads the day sorted by start time; today is requested without a date', () async {
    final list = await container.read(dayScheduleProvider(0).future);

    expect(list.map((b) => b.id), ['early', 'late']);
    expect(repository.dayCalls, [null]);
  });

  test('yesterday and tomorrow are requested by their date', () async {
    repository.byDay['2026-12-09'] = [makeVisit(id: 'y')];
    container
      ..listen(dayScheduleProvider(-1), (_, _) {})
      ..listen(dayScheduleProvider(1), (_, _) {});

    await container.read(dayScheduleProvider(-1).future);
    await container.read(dayScheduleProvider(1).future);

    expect(repository.dayCalls, containsAll(['2026-12-09', '2026-12-11']));
  });

  test('marking updates the list at once and keeps the server answer', () async {
    await container.read(dayScheduleProvider(0).future);
    final gate = Completer<void>();
    repository.markGate = gate.future;

    final pending = container
        .read(dayScheduleProvider(0).notifier)
        .mark('early', BookingStatus.attended);
    // Optimistic: changed before the server answered.
    expect(statuses(), [BookingStatus.attended, BookingStatus.confirmed]);

    gate.complete();
    expect(await pending, isNull);
    expect(statuses(), [BookingStatus.attended, BookingStatus.confirmed]);
    expect(repository.marks.single, (id: 'early', status: BookingStatus.attended));
  });

  test('a refusal puts only that visit back and returns the failure', () async {
    await container.read(dayScheduleProvider(0).future);
    repository.nextMarkFailure = const AppFailure(code: AppErrorCode.network);

    final failure = await container
        .read(dayScheduleProvider(0).notifier)
        .mark('early', BookingStatus.noShow);

    expect(failure?.code, AppErrorCode.network);
    expect(statuses(), [BookingStatus.confirmed, BookingStatus.confirmed]);
  });

  test('"not started" also reloads the list', () async {
    await container.read(dayScheduleProvider(0).future);
    repository.nextMarkFailure = const AppFailure(code: AppErrorCode.bookingNotStarted);

    final failure = await container
        .read(dayScheduleProvider(0).notifier)
        .mark('late', BookingStatus.attended);
    await container.read(dayScheduleProvider(0).future);

    expect(failure?.code, AppErrorCode.bookingNotStarted);
    expect(repository.dayCalls, hasLength(2));
  });

  test('undo goes back to confirmed', () async {
    await container.read(dayScheduleProvider(0).future);
    final notifier = container.read(dayScheduleProvider(0).notifier);
    await notifier.mark('early', BookingStatus.attended);

    expect(await notifier.mark('early', BookingStatus.confirmed), isNull);

    expect(statuses(), [BookingStatus.confirmed, BookingStatus.confirmed]);
  });

  test('marking an unknown visit or the same status does nothing', () async {
    await container.read(dayScheduleProvider(0).future);
    final notifier = container.read(dayScheduleProvider(0).notifier);

    expect(await notifier.mark('nope', BookingStatus.attended), isNull);
    expect(await notifier.mark('early', BookingStatus.confirmed), isNull);

    expect(repository.marks, isEmpty);
  });
}

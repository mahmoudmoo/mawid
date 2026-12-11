import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';

import '../../../helpers/fakes.dart';

Map<String, Object?> visitJson({String status = 'CONFIRMED', String source = 'AGENT'}) => {
  'id': 'v1',
  'code': 'MW-2041',
  'status': status,
  'source': source,
  'startsAt': '2026-12-10T16:30:00+02:00',
  'endsAt': '2026-12-10T17:00:00+02:00',
  'timeZone': 'Africa/Cairo',
  'doctor': {'id': 'd1'},
  'patient': {'id': 'p1', 'fullName': 'Nour Hany', 'phone': null},
};

void main() {
  group('DoctorBooking.fromJson', () {
    test('reads the staff booking shape', () {
      final visit = DoctorBooking.fromJson(visitJson(status: 'NO_SHOW'));
      expect(visit.patientName, 'Nour Hany');
      expect(visit.status, BookingStatus.noShow);
      expect(visit.source, BookingSource.agent);
      expect(visit.time.minutes, 16 * 60 + 30);
    });

    test('a payload without a patient is a contract break', () {
      final json = visitJson()..remove('patient');
      expect(
        () => DoctorBooking.fromJson(json),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
      );
    });

    test('an unknown status is a contract break', () {
      expect(() => DoctorBooking.fromJson(visitJson(status: 'WEIRD')), throwsA(isA<AppFailure>()));
    });
  });

  group('hasStarted', () {
    final visit = makeVisit(); // starts 16:30 Cairo = 14:30 UTC
    test('is false a moment before the start', () {
      expect(visit.hasStarted(DateTime.utc(2026, 12, 10, 14, 29, 59)), isFalse);
    });

    test('is true at the start and after, in any time zone representation', () {
      expect(visit.hasStarted(DateTime.utc(2026, 12, 10, 14, 30)), isTrue);
      expect(visit.hasStarted(DateTime.utc(2026, 12, 10, 18)), isTrue);
    });
  });

  group('statsOf', () {
    test('counts seen and still-confirmed visits; no-shows are neither', () {
      final stats = statsOf([
        makeVisit(id: 'a', status: BookingStatus.attended),
        makeVisit(id: 'b'),
        makeVisit(id: 'c'),
        makeVisit(id: 'd', status: BookingStatus.noShow),
      ]);
      expect((stats.total, stats.seen, stats.left), (4, 1, 2));
    });

    test('an empty day is all zeros', () {
      final stats = statsOf(const []);
      expect((stats.total, stats.seen, stats.left), (0, 0, 0));
    });
  });

  group('nextPatient (injected clock)', () {
    final first = makeVisit(
      id: 'first',
      startsAt: '2026-12-10T16:00:00+02:00',
      endsAt: '2026-12-10T16:30:00+02:00',
    );
    final second = makeVisit(id: 'second'); // the default 16:30 to 17:00 slot
    final third = makeVisit(
      id: 'third',
      startsAt: '2026-12-10T17:00:00+02:00',
      endsAt: '2026-12-10T17:30:00+02:00',
    );

    test('before the day starts it is the first visit', () {
      expect(nextPatient([third, second, first], DateTime.utc(2026, 12, 10, 12))?.id, 'first');
    });

    test('a visit that is running (within its length) is still next', () {
      // 16:20 Cairo: the 16:00 visit has not used up its 30 minutes.
      expect(nextPatient([first, second], DateTime.utc(2026, 12, 10, 14, 20))?.id, 'first');
    });

    test('once the visit length has passed the next confirmed one takes over', () {
      // 16:30 Cairo exactly: the first slot is over.
      expect(nextPatient([first, second], DateTime.utc(2026, 12, 10, 14, 30))?.id, 'second');
    });

    test('marked and no-show visits are skipped', () {
      final done = first.withStatus(BookingStatus.attended);
      final missed = second.withStatus(BookingStatus.noShow);
      expect(nextPatient([done, missed, third], DateTime.utc(2026, 12, 10, 12))?.id, 'third');
    });

    test('nobody is next after the last slot, or on an empty day', () {
      expect(nextPatient([first, second], DateTime.utc(2026, 12, 10, 16)), isNull);
      expect(nextPatient(const [], DateTime.utc(2026, 12, 10, 12)), isNull);
    });
  });
}

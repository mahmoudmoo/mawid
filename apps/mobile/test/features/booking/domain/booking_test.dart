import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/domain/booking.dart';

import '../../../helpers/fakes.dart';

Map<String, Object?> bookingJson({String status = 'CONFIRMED', String source = 'APP'}) => {
  'id': 'b1',
  'code': 'MW-2041',
  'status': status,
  'source': source,
  'startsAt': '2026-12-12T16:30:00+02:00',
  'endsAt': '2026-12-12T17:00:00+02:00',
  'timeZone': 'Africa/Cairo',
  'doctor': {
    'id': 'd1',
    'nameEn': 'Dr. Ahmed Samir',
    'nameAr': 'د. أحمد سمير',
    'specialty': {'key': 'dentistry', 'nameEn': 'Dentistry', 'nameAr': 'أسنان'},
    'feeEgp': 300,
  },
  'cancelledAt': null,
  'rescheduledFromId': null,
  'needsReschedule': true,
};

void main() {
  group('Booking.fromJson', () {
    test('reads the API shape', () {
      final booking = Booking.fromJson(bookingJson(status: 'NO_SHOW', source: 'AGENT'));
      expect(booking.code, 'MW-2041');
      expect(booking.status, BookingStatus.noShow);
      expect(booking.source, BookingSource.agent);
      expect(booking.doctorName('ar'), 'د. أحمد سمير');
      expect(booking.doctorName('en'), 'Dr. Ahmed Samir');
      expect(booking.specialty.key, 'dentistry');
      expect(booking.feeEgp, 300);
      expect(booking.needsReschedule, isTrue);
      expect(booking.time.minutes, 16 * 60 + 30);
    });

    test('rejects a payload it cannot interpret', () {
      expect(() => Booking.fromJson(null), throwsA(isA<AppFailure>()));
      expect(
        () => Booking.fromJson(const <String, Object?>{'id': 'x'}),
        throwsA(isA<AppFailure>()),
      );
      expect(() => Booking.fromJson(bookingJson(status: 'WEIRD')), throwsA(isA<AppFailure>()));
      expect(() => Booking.fromJson(bookingJson(source: 'FAX')), throwsA(isA<AppFailure>()));
    });
  });

  group('canChange', () {
    // The visit starts at 14:30 UTC.
    final booking = makeBooking();

    test('is true while more than two hours remain', () {
      expect(booking.canChange(DateTime.utc(2026, 12, 12, 12, 29)), isTrue);
    });

    test('is false exactly at, and inside, the two-hour window', () {
      expect(booking.canChange(DateTime.utc(2026, 12, 12, 12, 30)), isFalse);
      expect(booking.canChange(DateTime.utc(2026, 12, 12, 14)), isFalse);
    });

    test('is false for a booking that is not confirmed', () {
      final cancelled = makeBooking(status: BookingStatus.cancelled);
      expect(cancelled.canChange(DateTime.utc(2026, 12)), isFalse);
    });
  });
}

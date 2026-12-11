import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/data/dio_bookings_repository.dart';
import 'package:mawid/features/booking/domain/booking.dart';

import '../../../helpers/fakes.dart';
import '../domain/booking_test.dart' show bookingJson;

void main() {
  late ScriptedAdapter adapter;
  late DioBookingsRepository repository;

  void script(Future<Reply> Function(RequestOptions) respond) {
    adapter = ScriptedAdapter(respond);
    repository = DioBookingsRepository(
      Dio(BaseOptions(baseUrl: 'http://api.test'))..httpClientAdapter = adapter,
    );
  }

  test('create POSTs the slot with the Idempotency-Key header and returns the booking', () async {
    script((_) async => Reply(201, {'booking': bookingJson()}));

    final booking = await repository.create(
      doctorId: 'd1',
      startsAt: '2026-12-12T16:30:00+02:00',
      idempotencyKey: 'key-1',
    );

    final request = adapter.requests.single;
    expect(request.method, 'POST');
    expect(request.path, '/bookings');
    expect(request.headers['Idempotency-Key'], 'key-1');
    expect(request.data, {'doctorId': 'd1', 'startsAt': '2026-12-12T16:30:00+02:00'});
    expect(booking.code, 'MW-2041');
  });

  test('create maps SLOT_TAKEN to a typed failure', () async {
    script((_) async => Reply(409, errorJson('SLOT_TAKEN')));

    await expectLater(
      repository.create(doctorId: 'd1', startsAt: 'x', idempotencyKey: 'k'),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.slotTaken)),
    );
  });

  test('mine asks for the requested list and decodes it', () async {
    script(
      (_) async => Reply(200, {
        'bookings': [bookingJson(), bookingJson(status: 'ATTENDED')],
      }),
    );

    final past = await repository.mine(BookingList.past);

    expect(adapter.requests.single.path, '/bookings/me');
    expect(adapter.requests.single.queryParameters, {'status': 'past'});
    expect(past.map((b) => b.status), [BookingStatus.confirmed, BookingStatus.attended]);
  });

  test('mine rejects a body without a list', () async {
    script((_) async => const Reply(200, {'nope': true}));

    await expectLater(
      repository.mine(BookingList.upcoming),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('cancel POSTs to the booking and maps the 2-hour window failure', () async {
    script((_) async => Reply(200, {'booking': bookingJson(status: 'CANCELLED')}));
    final cancelled = await repository.cancel('b/1');
    expect(adapter.requests.single.path, '/bookings/b%2F1/cancel');
    expect(cancelled.status, BookingStatus.cancelled);

    script((_) async => Reply(409, errorJson('TOO_LATE_TO_CANCEL')));
    await expectLater(
      repository.cancel('b1'),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.tooLateToCancel)),
    );
  });

  test('reschedule POSTs the new start and returns the new booking', () async {
    script((_) async => Reply(200, {'booking': bookingJson()}));

    final moved = await repository.reschedule('b1', startsAt: '2026-12-13T17:00:00+02:00');

    expect(adapter.requests.single.path, '/bookings/b1/reschedule');
    expect(adapter.requests.single.data, {'startsAt': '2026-12-13T17:00:00+02:00'});
    expect(moved.id, 'b1');
  });
}

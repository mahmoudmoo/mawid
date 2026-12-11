import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/data/dio_doctor_bookings_repository.dart';
import 'package:mocktail/mocktail.dart';

class _MockDio extends Mock implements Dio {}

Response<T> _ok<T>(T? data) =>
    Response<T>(requestOptions: RequestOptions(), statusCode: 200, data: data);

Map<String, Object?> _visit({String status = 'CONFIRMED'}) => {
  'id': 'v/1',
  'code': 'MW-1',
  'status': status,
  'source': 'APP',
  'startsAt': '2026-12-10T16:30:00+02:00',
  'endsAt': '2026-12-10T17:00:00+02:00',
  'patient': {'id': 'p1', 'fullName': 'Nour Hany', 'phone': null},
};

void main() {
  late _MockDio dio;
  late DioDoctorBookingsRepository repository;

  setUp(() {
    dio = _MockDio();
    repository = DioDoctorBookingsRepository(dio);
  });

  test('forDay without a date asks for the clinic today', () async {
    when(() => dio.get<Map<String, dynamic>>('/doctor/bookings', queryParameters: {})).thenAnswer(
      (_) async => _ok<Map<String, dynamic>>({
        'bookings': [_visit()],
      }),
    );

    final visits = await repository.forDay();

    expect(visits.single.patientName, 'Nour Hany');
  });

  test('forDay sends the date when one is given', () async {
    when(
      () => dio.get<Map<String, dynamic>>(
        '/doctor/bookings',
        queryParameters: {'date': '2026-12-11'},
      ),
    ).thenAnswer((_) async => _ok<Map<String, dynamic>>({'bookings': <Object>[]}));

    expect(await repository.forDay(date: '2026-12-11'), isEmpty);
  });

  test('a body without the list is reported as unknown', () async {
    when(
      () => dio.get<Map<String, dynamic>>('/doctor/bookings', queryParameters: {}),
    ).thenAnswer((_) async => _ok<Map<String, dynamic>>({}));

    await expectLater(
      repository.forDay(),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('setStatus POSTs the wire status to the encoded id and returns the booking', () async {
    when(
      () => dio.post<Map<String, dynamic>>(
        '/doctor/bookings/v%2F1/status',
        data: {'status': 'NO_SHOW'},
      ),
    ).thenAnswer((_) async => _ok<Map<String, dynamic>>({'booking': _visit(status: 'NO_SHOW')}));

    final saved = await repository.setStatus('v/1', BookingStatus.noShow);

    expect(saved.status, BookingStatus.noShow);
  });

  test('a refusal becomes an AppFailure with the API code', () async {
    when(() => dio.post<Map<String, dynamic>>(any(), data: any(named: 'data'))).thenThrow(
      DioException(
        requestOptions: RequestOptions(),
        type: DioExceptionType.badResponse,
        response: Response<Map<String, dynamic>>(
          requestOptions: RequestOptions(),
          statusCode: 409,
          data: {
            'error': {'code': 'BOOKING_NOT_STARTED', 'message': 'x', 'requestId': 'r1'},
          },
        ),
      ),
    );

    await expectLater(
      repository.setStatus('v1', BookingStatus.attended),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.bookingNotStarted)),
    );
  });
}

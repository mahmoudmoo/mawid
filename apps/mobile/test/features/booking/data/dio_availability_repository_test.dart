import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mocktail/mocktail.dart';

class _MockDio extends Mock implements Dio {}

Response<T> _ok<T>(T? data) =>
    Response<T>(requestOptions: RequestOptions(), statusCode: 200, data: data);

void main() {
  late _MockDio dio;
  late DioAvailabilityRepository repository;

  setUp(() {
    dio = _MockDio();
    repository = DioAvailabilityRepository(dio);
  });

  test('forDoctor GETs the days and decodes slots with their wall time', () async {
    when(
      () => dio.get<Map<String, dynamic>>(
        '/doctors/d%2F1/availability',
        queryParameters: any(named: 'queryParameters'),
      ),
    ).thenAnswer(
      (_) async => _ok<Map<String, dynamic>>({
        'doctorId': 'd/1',
        'timeZone': 'Africa/Cairo',
        'visitMinutes': 30,
        'days': [
          {'date': '2026-12-11', 'closed': true, 'slots': <dynamic>[]},
          {
            'date': '2026-12-12',
            'closed': false,
            'slots': [
              {
                'startsAt': '2026-12-12T16:00:00+02:00',
                'endsAt': '2026-12-12T16:30:00+02:00',
                'available': false,
              },
              {
                'startsAt': '2026-12-12T16:30:00+02:00',
                'endsAt': '2026-12-12T17:00:00+02:00',
                'available': true,
              },
            ],
          },
        ],
      }),
    );

    final result = await repository.forDoctor('d/1', days: 7);

    expect(result.days.map((d) => d.closed), [true, false]);
    expect(result.days.last.slots.first.time.minutes, 16 * 60);
    expect(result.days.last.slots.first.available, isFalse);
    expect(result.nextFree?.slot.startsAt, '2026-12-12T16:30:00+02:00');
    verify(
      () => dio.get<Map<String, dynamic>>(
        '/doctors/d%2F1/availability',
        queryParameters: {'days': 7},
      ),
    ).called(1);
  });

  test('a malformed body is an unknown failure', () async {
    when(
      () => dio.get<Map<String, dynamic>>(any(), queryParameters: any(named: 'queryParameters')),
    ).thenAnswer((_) async => _ok<Map<String, dynamic>>({'days': 'nope'}));

    await expectLater(
      repository.forDoctor('d1'),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('dio errors surface as typed failures (404 unknown doctor)', () async {
    when(
      () => dio.get<Map<String, dynamic>>(any(), queryParameters: any(named: 'queryParameters')),
    ).thenThrow(
      DioException(
        requestOptions: RequestOptions(),
        response: Response<dynamic>(
          requestOptions: RequestOptions(),
          statusCode: 404,
          data: {
            'error': {'code': 'DOCTOR_NOT_FOUND', 'message': 'x', 'requestId': 'r1'},
          },
        ),
        type: DioExceptionType.badResponse,
      ),
    );

    await expectLater(
      repository.forDoctor('d1'),
      throwsA(isA<AppFailure>().having((f) => f.requestId, 'requestId', 'r1')),
    );
  });
}

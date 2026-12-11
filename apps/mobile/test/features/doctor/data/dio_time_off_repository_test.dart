import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/doctor/data/dio_time_off_repository.dart';
import 'package:mocktail/mocktail.dart';

class _MockDio extends Mock implements Dio {}

Response<T> _ok<T>(T? data, [int status = 200]) =>
    Response<T>(requestOptions: RequestOptions(), statusCode: status, data: data);

void main() {
  late _MockDio dio;
  late DioTimeOffRepository repository;

  setUp(() {
    dio = _MockDio();
    repository = DioTimeOffRepository(dio);
  });

  test('list GETs /doctor/time-off and decodes the blocks', () async {
    when(() => dio.get<List<dynamic>>('/doctor/time-off')).thenAnswer(
      (_) async => _ok<List<dynamic>>([
        {
          'id': 't1',
          'startsAt': '2026-12-13T16:00:00+02:00',
          'endsAt': '2026-12-13T18:00:00+02:00',
          'reason': 'Conference',
        },
      ]),
    );

    final blocks = await repository.list();

    expect(blocks, hasLength(1));
    expect(blocks.single.id, 't1');
    expect(blocks.single.reason, 'Conference');
    expect(blocks.single.start.minutes, 960);
  });

  test('days GETs /doctor/time-off/days', () async {
    when(() => dio.get<Map<String, dynamic>>('/doctor/time-off/days')).thenAnswer(
      (_) async => _ok<Map<String, dynamic>>({
        'timeZone': 'Africa/Cairo',
        'days': [
          {'date': '2026-12-12', 'weekday': 6, 'offset': '+02:00', 'open': false},
          {'date': '2026-12-13', 'weekday': 0, 'offset': '+02:00', 'open': true},
        ],
      }),
    );

    final days = await repository.days();

    expect(days.map((d) => d.open), [false, true]);
    expect(days.last.offset, '+02:00');
  });

  test('block POSTs the instants and trimmed reason, and counts affected bookings', () async {
    when(
      () => dio.post<Map<String, dynamic>>('/doctor/time-off', data: any(named: 'data')),
    ).thenAnswer(
      (_) async => _ok<Map<String, dynamic>>({
        'id': 't2',
        'affectedBookings': [
          {'id': 'b1'},
          {'id': 'b2'},
        ],
      }, 201),
    );

    final result = await repository.block(
      startsAt: '2026-12-13T16:00:00+02:00',
      endsAt: '2026-12-13T18:00:00+02:00',
      reason: '  Conference ',
    );

    expect(result.affectedBookings, 2);
    final body =
        verify(
              () => dio.post<Map<String, dynamic>>(
                '/doctor/time-off',
                data: captureAny(named: 'data'),
              ),
            ).captured.single
            as Map<String, dynamic>;
    expect(body, {
      'startsAt': '2026-12-13T16:00:00+02:00',
      'endsAt': '2026-12-13T18:00:00+02:00',
      'reason': 'Conference',
    });
  });

  test('block leaves the reason out when it is blank', () async {
    when(
      () => dio.post<Map<String, dynamic>>('/doctor/time-off', data: any(named: 'data')),
    ).thenAnswer(
      (_) async => _ok<Map<String, dynamic>>({'id': 't2', 'affectedBookings': <dynamic>[]}, 201),
    );

    await repository.block(startsAt: 'a', endsAt: 'b', reason: '   ');

    final body =
        verify(
              () => dio.post<Map<String, dynamic>>(
                '/doctor/time-off',
                data: captureAny(named: 'data'),
              ),
            ).captured.single
            as Map<String, dynamic>;
    expect(body.containsKey('reason'), isFalse);
  });

  test('unblock DELETEs the encoded id', () async {
    when(
      () => dio.delete<void>('/doctor/time-off/t%2F1'),
    ).thenAnswer((_) async => _ok<void>(null, 204));

    await repository.unblock('t/1');

    verify(() => dio.delete<void>('/doctor/time-off/t%2F1')).called(1);
  });

  test('a body without the expected list is an unknown failure', () async {
    when(
      () => dio.get<List<dynamic>>('/doctor/time-off'),
    ).thenAnswer((_) async => _ok<List<dynamic>>(null));

    await expectLater(
      repository.list(),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('dio errors surface as typed failures', () async {
    when(() => dio.delete<void>(any())).thenThrow(
      DioException(
        requestOptions: RequestOptions(),
        response: Response<dynamic>(
          requestOptions: RequestOptions(),
          statusCode: 404,
          data: {
            'error': {'code': 'NOT_FOUND', 'message': 'x', 'requestId': 'r1'},
          },
        ),
        type: DioExceptionType.badResponse,
      ),
    );

    await expectLater(
      repository.unblock('t1'),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.notFound)),
    );
  });
}

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/doctor/data/dio_week_stats_repository.dart';
import 'package:mocktail/mocktail.dart';

class _MockDio extends Mock implements Dio {}

Response<Map<String, dynamic>> _ok(Map<String, dynamic>? data) =>
    Response<Map<String, dynamic>>(requestOptions: RequestOptions(), statusCode: 200, data: data);

void main() {
  late _MockDio dio;
  late DioWeekStatsRepository repository;

  setUp(() {
    dio = _MockDio();
    repository = DioWeekStatsRepository(dio);
  });

  test('GETs /doctor/stats/week and decodes the numbers', () async {
    when(() => dio.get<Map<String, dynamic>>('/doctor/stats/week')).thenAnswer(
      (_) async => _ok({'week': '2026-W50', 'bookings': 12, 'viaAssistant': 5, 'noShowPct': 4.2}),
    );

    final stats = await repository.week();

    expect(stats.week, '2026-W50');
    expect(stats.bookings, 12);
    expect(stats.viaAssistant, 5);
    expect(stats.noShowPct, 4.2);
  });

  test('reads a whole-number or missing no-show share', () async {
    when(() => dio.get<Map<String, dynamic>>('/doctor/stats/week')).thenAnswer(
      (_) async => _ok({'week': '2026-W50', 'bookings': 0, 'viaAssistant': 0, 'noShowPct': null}),
    );
    expect((await repository.week()).noShowPct, isNull);

    when(() => dio.get<Map<String, dynamic>>('/doctor/stats/week')).thenAnswer(
      (_) async => _ok({'week': '2026-W50', 'bookings': 4, 'viaAssistant': 1, 'noShowPct': 25}),
    );
    expect((await repository.week()).noShowPct, 25.0);
  });

  test('an empty body is a broken contract', () async {
    when(
      () => dio.get<Map<String, dynamic>>('/doctor/stats/week'),
    ).thenAnswer((_) async => _ok(null));

    await expectLater(
      repository.week(),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('network failures become an AppFailure', () async {
    when(() => dio.get<Map<String, dynamic>>('/doctor/stats/week')).thenThrow(
      DioException(requestOptions: RequestOptions(), type: DioExceptionType.connectionError),
    );

    await expectLater(repository.week(), throwsA(isA<AppFailure>()));
  });
}

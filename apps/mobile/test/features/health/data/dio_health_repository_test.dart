import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/health/data/dio_health_repository.dart';
import 'package:mawid/features/health/domain/health_response.dart';
import 'package:mocktail/mocktail.dart';

class _MockDio extends Mock implements Dio {}

void main() {
  late _MockDio dio;
  late DioHealthRepository repository;
  final options = RequestOptions(path: '/health');

  setUp(() {
    dio = _MockDio();
    repository = DioHealthRepository(dio);
  });

  test('GETs /health and decodes the body', () async {
    when(() => dio.get<Map<String, dynamic>>('/health')).thenAnswer(
      (_) async => Response(
        requestOptions: options,
        statusCode: 200,
        data: {'status': 'ok', 'version': 'v1', 'uptime': 3},
      ),
    );

    expect(await repository.fetch(), const HealthResponse(status: 'ok', version: 'v1', uptime: 3));
  });

  test('an empty body is an unknown failure', () async {
    when(
      () => dio.get<Map<String, dynamic>>('/health'),
    ).thenAnswer((_) async => Response(requestOptions: options, statusCode: 200));

    await expectLater(
      repository.fetch(),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('dio errors become AppFailure', () async {
    when(() => dio.get<Map<String, dynamic>>('/health')).thenThrow(
      DioException(
        requestOptions: options,
        type: DioExceptionType.badResponse,
        response: Response(
          requestOptions: options,
          statusCode: 503,
          data: {
            'error': {'code': 'INTERNAL_ERROR', 'message': 'down', 'requestId': 'r-9'},
          },
        ),
      ),
    );

    await expectLater(
      repository.fetch(),
      throwsA(
        isA<AppFailure>()
            .having((f) => f.code, 'code', AppErrorCode.internalError)
            .having((f) => f.requestId, 'requestId', 'r-9'),
      ),
    );
  });

  test('provider wires the shared dio client', () {
    final container = ProviderContainer(overrides: [dioProvider.overrideWithValue(dio)]);
    addTearDown(container.dispose);
    expect(container.read(healthRepositoryProvider), isA<DioHealthRepository>());
  });
}

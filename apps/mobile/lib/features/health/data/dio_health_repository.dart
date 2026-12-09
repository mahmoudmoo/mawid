import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/dio_client.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/health/domain/health_repository.dart';
import 'package:mawid/features/health/domain/health_response.dart';

/// [HealthRepository] over HTTP — the reference implementation every later repository copies:
/// dio call wrapped in [guardRequest], JSON decoded into a freezed model.
class DioHealthRepository implements HealthRepository {
  DioHealthRepository(this._dio);

  final Dio _dio;

  @override
  Future<HealthResponse> fetch() => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>('/health');
    final body = response.data;
    if (body == null) {
      throw const AppFailure(code: AppErrorCode.unknown);
    }
    return HealthResponse.fromJson(body);
  });
}

final healthRepositoryProvider = Provider<HealthRepository>(
  (ref) => DioHealthRepository(ref.watch(dioProvider)),
);

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/doctor/domain/week_stats.dart';
import 'package:mawid/features/doctor/domain/week_stats_repository.dart';

/// [WeekStatsRepository] over HTTP.
class DioWeekStatsRepository implements WeekStatsRepository {
  DioWeekStatsRepository(this._dio);

  final Dio _dio;

  @override
  Future<WeekStats> week() => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>('/doctor/stats/week');
    final data = response.data;
    // A 2xx answer without the expected body is a broken contract: report it as unknown.
    if (data == null) throw const AppFailure(code: AppErrorCode.unknown);
    return WeekStats.fromJson(data);
  });
}

final weekStatsRepositoryProvider = Provider<WeekStatsRepository>(
  (ref) => DioWeekStatsRepository(ref.watch(dioProvider)),
);

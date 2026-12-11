import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/domain/time_off_repository.dart';

/// [TimeOffRepository] over HTTP.
class DioTimeOffRepository implements TimeOffRepository {
  DioTimeOffRepository(this._dio);

  final Dio _dio;

  @override
  Future<List<TimeOffBlock>> list() => guardRequest(() async {
    final response = await _dio.get<List<dynamic>>('/doctor/time-off');
    return [
      for (final item in _body(response.data)) TimeOffBlock.fromJson(item as Map<String, dynamic>),
    ];
  });

  @override
  Future<List<TimeOffDay>> days() => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>('/doctor/time-off/days');
    final days = _body(response.data?['days'] as List<dynamic>?);
    return [for (final item in days) TimeOffDay.fromJson(item as Map<String, dynamic>)];
  });

  @override
  Future<BlockResult> block({required String startsAt, required String endsAt, String? reason}) =>
      guardRequest(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/doctor/time-off',
          data: {
            'startsAt': startsAt,
            'endsAt': endsAt,
            if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
          },
        );
        final affected = _body(response.data?['affectedBookings'] as List<dynamic>?);
        return BlockResult(affectedBookings: affected.length);
      });

  @override
  Future<void> unblock(String id) => guardRequest(() async {
    await _dio.delete<void>('/doctor/time-off/${Uri.encodeComponent(id)}');
  });

  /// A 2xx answer without the expected body is a broken contract: report it as unknown.
  List<dynamic> _body(List<dynamic>? data) {
    if (data == null) throw const AppFailure(code: AppErrorCode.unknown);
    return data;
  }
}

final timeOffRepositoryProvider = Provider<TimeOffRepository>(
  (ref) => DioTimeOffRepository(ref.watch(dioProvider)),
);

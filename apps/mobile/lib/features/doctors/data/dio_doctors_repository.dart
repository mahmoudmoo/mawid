import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';
import 'package:mawid/features/doctors/domain/doctors_repository.dart';

/// [DoctorsRepository] over HTTP.
class DioDoctorsRepository implements DoctorsRepository {
  DioDoctorsRepository(this._dio);

  final Dio _dio;

  @override
  Future<List<Specialty>> specialties() => guardRequest(() async {
    final response = await _dio.get<List<dynamic>>('/specialties');
    return [for (final item in _list(response.data)) Specialty.fromJson(item)];
  });

  @override
  Future<List<Doctor>> doctors({String? specialtyKey}) => guardRequest(() async {
    final response = await _dio.get<List<dynamic>>(
      '/doctors',
      queryParameters: {if (specialtyKey != null) 'specialty': specialtyKey},
    );
    return [for (final item in _list(response.data)) Doctor.fromJson(item)];
  });

  @override
  Future<Doctor> doctor(String id) => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>('/doctors/${Uri.encodeComponent(id)}');
    return Doctor.fromJson(response.data);
  });

  /// A 2xx answer without the expected body is a broken contract: report it as unknown.
  List<dynamic> _list(List<dynamic>? data) {
    if (data == null) throw const AppFailure(code: AppErrorCode.unknown);
    return data;
  }
}

final doctorsRepositoryProvider = Provider<DoctorsRepository>(
  (ref) => DioDoctorsRepository(ref.watch(dioProvider)),
);

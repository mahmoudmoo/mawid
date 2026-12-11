import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/booking/domain/availability.dart';
import 'package:mawid/features/booking/domain/availability_repository.dart';

/// [AvailabilityRepository] over HTTP.
class DioAvailabilityRepository implements AvailabilityRepository {
  DioAvailabilityRepository(this._dio);

  final Dio _dio;

  @override
  Future<DoctorAvailability> forDoctor(String doctorId, {int days = 14}) => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/doctors/${Uri.encodeComponent(doctorId)}/availability',
      queryParameters: {'days': days},
    );
    return DoctorAvailability.fromJson(response.data);
  });
}

final availabilityRepositoryProvider = Provider<AvailabilityRepository>(
  (ref) => DioAvailabilityRepository(ref.watch(dioProvider)),
);

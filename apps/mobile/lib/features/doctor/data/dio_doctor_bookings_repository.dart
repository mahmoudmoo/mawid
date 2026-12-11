import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';
import 'package:mawid/features/doctor/domain/doctor_bookings_repository.dart';

/// [DoctorBookingsRepository] over HTTP.
class DioDoctorBookingsRepository implements DoctorBookingsRepository {
  DioDoctorBookingsRepository(this._dio);

  final Dio _dio;

  @override
  Future<List<DoctorBooking>> forDay({String? date}) => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/doctor/bookings',
      queryParameters: {if (date != null) 'date': date},
    );
    final bookings = response.data?['bookings'];
    if (bookings is! List<dynamic>) {
      throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed bookings payload');
    }
    return [for (final b in bookings) DoctorBooking.fromJson(b)];
  });

  @override
  Future<DoctorBooking> setStatus(String id, BookingStatus status) => guardRequest(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/doctor/bookings/${Uri.encodeComponent(id)}/status',
      data: {'status': status.wire},
    );
    return DoctorBooking.fromJson(response.data?['booking']);
  });
}

final doctorBookingsRepositoryProvider = Provider<DoctorBookingsRepository>(
  (ref) => DioDoctorBookingsRepository(ref.watch(dioProvider)),
);

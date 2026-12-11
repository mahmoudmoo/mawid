import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/booking/domain/bookings_repository.dart';

/// [BookingsRepository] over HTTP.
class DioBookingsRepository implements BookingsRepository {
  DioBookingsRepository(this._dio);

  final Dio _dio;

  @override
  Future<Booking> create({
    required String doctorId,
    required String startsAt,
    required String idempotencyKey,
  }) => guardRequest(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/bookings',
      data: {'doctorId': doctorId, 'startsAt': startsAt},
      options: Options(headers: {'Idempotency-Key': idempotencyKey}),
    );
    return _booking(response.data);
  });

  @override
  Future<List<Booking>> mine(BookingList list) => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/bookings/me',
      queryParameters: {'status': list.name},
    );
    final bookings = response.data?['bookings'];
    if (bookings is! List<dynamic>) {
      throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed bookings payload');
    }
    return [for (final b in bookings) Booking.fromJson(b)];
  });

  @override
  Future<Booking> cancel(String id) => guardRequest(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/bookings/${Uri.encodeComponent(id)}/cancel',
    );
    return _booking(response.data);
  });

  @override
  Future<Booking> reschedule(String id, {required String startsAt}) => guardRequest(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/bookings/${Uri.encodeComponent(id)}/reschedule',
      data: {'startsAt': startsAt},
    );
    return _booking(response.data);
  });

  Booking _booking(Map<String, dynamic>? body) => Booking.fromJson(body?['booking']);
}

final bookingsRepositoryProvider = Provider<BookingsRepository>(
  (ref) => DioBookingsRepository(ref.watch(dioProvider)),
);

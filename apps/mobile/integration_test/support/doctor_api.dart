import 'package:dio/dio.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/network/dio_client.dart';

/// The seeded doctor acting through the real API, as the clinic does while the patient's app is
/// open. Journeys that need "the doctor blocks time" use this instead of driving a second app.
class DoctorApi {
  DoctorApi._(this._dio);

  final Dio _dio;

  static Future<DoctorApi> signIn(String email, String password) async {
    final dio = createDio(baseUrl: Env.apiUrl);
    final response = await dio.post<Map<String, dynamic>>(
      '/auth/login',
      data: {'email': email, 'password': password},
    );
    final token = response.data?['accessToken'];
    if (token is! String) throw StateError('Doctor sign-in returned no access token');
    dio.options.headers['authorization'] = 'Bearer $token';
    return DoctorApi._(dio);
  }

  /// Blocks [length] from [startsAt]; returns the block's id and how many bookings it flagged.
  Future<({String id, int affected})> block(String startsAt, {required Duration length}) async {
    final start = DateTime.parse(startsAt).toUtc();
    final response = await _dio.post<Map<String, dynamic>>(
      '/doctor/time-off',
      data: {
        'startsAt': start.toIso8601String(),
        'endsAt': start.add(length).toIso8601String(),
        'reason': 'it-notifications',
      },
    );
    final body = response.data;
    final id = body?['id'];
    final affected = body?['affectedBookings'];
    if (id is! String || affected is! List<dynamic>) {
      throw StateError('Unexpected time-off answer: $body');
    }
    return (id: id, affected: affected.length);
  }

  Future<void> unblock(String id) async {
    await _dio.delete<void>('/doctor/time-off/$id');
  }
}

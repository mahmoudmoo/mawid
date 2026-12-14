import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/network/dio_client.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/auth/domain/auth_repository.dart';
import 'package:mawid/features/auth/domain/session.dart';

/// [AuthRepository] over HTTP in bearer mode (`X-Client: mobile`, set by [createDio]): the
/// API answers with the token pair in the JSON body and never sets a cookie.
///
/// It uses a client WITHOUT the auth interceptor: login/refresh must not carry an expired
/// bearer token, and a 401 from `/auth/refresh` must not trigger another refresh (a loop).
class DioAuthRepository implements AuthRepository {
  DioAuthRepository(this._dio);

  final Dio _dio;

  @override
  Future<Session> login({required String email, required String password}) => guardRequest(
    () async => Session.fromJson(
      (await _dio.post<Object?>('/auth/login', data: {'email': email, 'password': password})).data,
    ),
  );

  @override
  Future<Session> signup({
    required String fullName,
    required String email,
    required String password,
    required String locale,
  }) => guardRequest(
    () async => Session.fromJson(
      (await _dio.post<Object?>(
        '/auth/signup',
        data: {'fullName': fullName, 'email': email, 'password': password, 'locale': locale},
      )).data,
    ),
  );

  @override
  Future<Session> google({required String idToken, required String locale}) => guardRequest(
    () async => Session.fromJson(
      (await _dio.post<Object?>('/auth/google', data: {'idToken': idToken, 'locale': locale})).data,
    ),
  );

  @override
  Future<bool> demoEnabled() async {
    try {
      await _dio.get<Object?>('/auth/demo');
      return true;
    } on DioException {
      return false;
    }
  }

  @override
  Future<Session> demo({required String role}) => guardRequest(
    () async =>
        Session.fromJson((await _dio.post<Object?>('/auth/demo', data: {'role': role})).data),
  );

  @override
  Future<Session> refresh(String refreshToken) => guardRequest(
    () async => Session.fromJson(
      (await _dio.post<Object?>('/auth/refresh', data: {'refreshToken': refreshToken})).data,
    ),
  );

  @override
  Future<void> logout(String refreshToken) => guardRequest(() async {
    await _dio.post<void>('/auth/logout', data: {'refreshToken': refreshToken});
  });

  @override
  Future<AuthUser> me(String accessToken) => guardRequest(() async {
    final response = await _dio.get<Object?>(
      '/me',
      options: Options(headers: {'authorization': 'Bearer $accessToken'}),
    );
    return AuthUser.fromJson(response.data);
  });
}

/// The HTTP client for the auth endpoints: same base settings, no auth interceptor.
final authDioProvider = Provider<Dio>((ref) {
  final dio = createDio(baseUrl: Env.apiUrl);
  ref.onDispose(dio.close);
  return dio;
});

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => DioAuthRepository(ref.watch(authDioProvider)),
);

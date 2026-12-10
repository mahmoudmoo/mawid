import 'dart:async';

import 'package:dio/dio.dart';

/// What the interceptor needs from the session owner (implemented by the auth notifier), so the
/// network layer never depends on the auth feature's state management.
abstract interface class TokenAuthority {
  /// The current access token, or `null` when signed out.
  String? get accessToken;

  /// Gets a new access token using the refresh token. Implementations must be single-flight:
  /// concurrent callers share one network call (the API rotates refresh tokens, so a second
  /// parallel refresh would present an already-used token and revoke the whole session as a
  /// suspected theft). Returns `null` when no new token could be obtained.
  Future<String?> refreshAccessToken();
}

/// Attaches `Authorization: Bearer` and, on a 401, refreshes the token once and retries.
class AuthInterceptor extends Interceptor {
  AuthInterceptor({required this.authority, required this.retry});

  /// Resolved per call, so the interceptor can be built before the session owner exists.
  final TokenAuthority Function() authority;

  /// Re-sends a request through the full client (request-id and X-Client headers included).
  final Future<Response<dynamic>> Function(RequestOptions options) retry;

  static const _retriedKey = 'authRetried';
  static const _authHeader = 'authorization';

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final token = authority().accessToken;
    if (token != null && !options.headers.containsKey(_authHeader)) {
      options.headers[_authHeader] = 'Bearer $token';
    }
    handler.next(options);
  }

  @override
  Future<void> onError(DioException err, ErrorInterceptorHandler handler) async {
    final request = err.requestOptions;
    final sent = request.headers[_authHeader];
    // Only a request that carried a token can be fixed by a new one, and only once: a second
    // 401 after a successful refresh is a real "forbidden", not an expiry.
    if (err.response?.statusCode != 401 || sent == null || request.extra[_retriedKey] == true) {
      return handler.next(err);
    }

    final current = authority().accessToken;
    // A parallel request may already have refreshed while this one was in flight: reuse that
    // token instead of rotating again.
    final token =
        current != null && sent != 'Bearer $current'
            ? current
            : await authority().refreshAccessToken();
    if (token == null) return handler.next(err);

    request
      ..headers[_authHeader] = 'Bearer $token'
      ..extra[_retriedKey] = true;
    try {
      handler.resolve(await retry(request));
    } on DioException catch (retryError) {
      handler.next(retryError);
    }
  }
}

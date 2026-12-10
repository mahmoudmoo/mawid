import 'package:flutter/foundation.dart';

/// Machine-readable failure categories. The first group mirrors the API's
/// `ErrorCode` (`packages/shared/src/errors.ts`) one to one; the rest are client-side
/// conditions the API never sends. UI code branches on this, never on messages.
enum AppErrorCode {
  validationError('VALIDATION_ERROR'),
  unauthorized('UNAUTHORIZED'),
  forbidden('FORBIDDEN'),
  notFound('NOT_FOUND'),
  conflict('CONFLICT'),
  rateLimited('RATE_LIMITED'),
  badRequest('BAD_REQUEST'),

  /// 401 on login: wrong email or password (the API answers identically for both).
  invalidCredentials('INVALID_CREDENTIALS'),

  /// 409 on signup: the email already has an account.
  emailTaken('EMAIL_TAKEN'),

  /// 401 on refresh: the refresh token is expired, revoked or reused; sign in again.
  sessionExpired('SESSION_EXPIRED'),
  internalError('INTERNAL_ERROR'),

  /// No response at all: offline, DNS, refused connection, timeout, CORS rejection.
  network(null),

  /// A response we could not interpret (unknown code, non-envelope body).
  unknown(null);

  const AppErrorCode(this.wireValue);

  /// The value of `error.code` in the API envelope, or `null` for client-side codes.
  final String? wireValue;

  /// Maps an API `error.code` to a known code; anything unrecognised is [unknown] so a new
  /// server code degrades to a generic error instead of crashing the client.
  static AppErrorCode fromWire(String? value) {
    for (final code in values) {
      if (code.wireValue != null && code.wireValue == value) return code;
    }
    return unknown;
  }
}

/// A typed, user-presentable failure. Repositories throw only this, so widgets and notifiers
/// never see dio types.
@immutable
class AppFailure implements Exception {
  const AppFailure({
    required this.code,
    this.message,
    this.statusCode,
    this.requestId,
    this.details = const [],
  });

  final AppErrorCode code;

  /// Server message, English and developer-oriented. Never shown verbatim to users.
  final String? message;

  /// HTTP status, when there was a response.
  final int? statusCode;

  /// Correlation id from the API so a user-reported error can be found in the logs.
  final String? requestId;

  /// Field-level validation problems (`VALIDATION_ERROR` only).
  final List<FieldIssue> details;

  @override
  String toString() =>
      'AppFailure(${code.name}, status: $statusCode, requestId: $requestId, message: $message)';
}

/// One invalid field reported by the API's Zod validation.
@immutable
class FieldIssue {
  const FieldIssue({required this.path, required this.message});

  final String path;
  final String message;
}

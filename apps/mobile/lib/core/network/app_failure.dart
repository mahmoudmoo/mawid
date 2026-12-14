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

  /// 401 on Google sign-in: the API rejected the Google ID token.
  googleTokenInvalid('GOOGLE_TOKEN_INVALID'),

  /// 403 on Google sign-in: Google has not verified the account's email.
  googleEmailUnverified('GOOGLE_EMAIL_UNVERIFIED'),

  /// 503 on Google sign-in: the API has no Google client ids configured.
  googleSignInDisabled('GOOGLE_SIGN_IN_DISABLED'),

  /// 403 on a profile edit: demo accounts cannot change their name or phone.
  demoRestricted('DEMO_RESTRICTED'),

  /// 429 on an assistant message: the demo account used today's message allowance.
  demoQuotaExceeded('DEMO_QUOTA_EXCEEDED'),

  /// 503: the API's database is momentarily saturated; nothing was written, retry shortly.
  serviceBusy('SERVICE_BUSY'),
  internalError('INTERNAL_ERROR'),

  /// 409 on booking: someone else holds the slot (or the patient's own booking does).
  slotTaken('SLOT_TAKEN'),

  /// 409 on cancel/reschedule: inside the 2-hour window before the visit.
  tooLateToCancel('TOO_LATE_TO_CANCEL'),

  /// 409 on cancel/reschedule: the booking is no longer confirmed (already cancelled, attended).
  bookingNotActive('BOOKING_NOT_ACTIVE'),

  /// 409 on doctor attendance: the visit has not started yet.
  bookingNotStarted('BOOKING_NOT_STARTED'),

  /// 422 on booking: the time is not one of the doctor's slots any more (hours, time off).
  outsideWorkingHours('OUTSIDE_WORKING_HOURS'),

  /// 422 on booking: the slot starts in the past or inside the booking lead time.
  bookingTooSoon('BOOKING_TOO_SOON'),

  /// 410 on an assistant confirm: the proposal was not confirmed within 10 minutes.
  actionExpired('ACTION_EXPIRED'),

  /// 409 on an assistant confirm/dismiss: the proposal was already confirmed, dismissed or failed.
  actionAlreadyResolved('ACTION_ALREADY_RESOLVED'),

  /// 503 (or a stream `error` event): the assistant is not available on this deployment.
  aiUnavailable('AI_UNAVAILABLE'),

  /// Stream `error` event: the assistant did not finish in time.
  aiTimeout('AI_TIMEOUT'),

  /// Google's own sign-in step failed on the device for a reason we can't name more precisely.
  googleUnavailable(null),

  /// Google refused this build of the app: the Android OAuth client (package + signing SHA-1),
  /// the `serverClientId` or the consent screen don't match. Retrying won't help.
  googleMisconfigured(null),

  /// Google's sign-in flow was interrupted (process killed, flow replaced); retrying may work.
  googleInterrupted(null),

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

  /// One line for the "details" text under an error: what a developer needs to find the cause
  /// (HTTP status, API or client code, raw message, request id). Nothing secret: the message is
  /// the server's or Google's own text, never a token.
  String get diagnostics => [
    if (statusCode != null) 'HTTP $statusCode',
    code.wireValue ?? code.name,
    if (message case final text? when text.isNotEmpty) text,
    if (requestId != null) 'request $requestId',
  ].join(' · ');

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

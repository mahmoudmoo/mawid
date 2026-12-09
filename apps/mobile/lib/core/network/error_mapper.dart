import 'package:dio/dio.dart';
import 'package:mawid/core/network/app_failure.dart';

/// Header the API uses to echo the request correlation id (see `request-id.ts` in the API).
const requestIdHeader = 'x-request-id';

/// Converts any dio failure into an [AppFailure].
///
/// The API answers every non-2xx with `{ error: { code, message, requestId, details? } }`.
/// Anything else (HTML from a proxy, empty body) still maps to a typed failure so the UI can
/// always show a sensible message instead of crashing on an unexpected shape.
AppFailure mapDioException(DioException error) {
  switch (error.type) {
    case DioExceptionType.connectionError:
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.transformTimeout:
      return const AppFailure(code: AppErrorCode.network);
    case DioExceptionType.badResponse:
      return _fromResponse(error.response);
    case DioExceptionType.badCertificate:
    case DioExceptionType.cancel:
    case DioExceptionType.unknown:
      // On web, a CORS rejection or offline browser surfaces as `unknown` with no response.
      if (error.response == null) {
        return const AppFailure(code: AppErrorCode.network);
      }
      return _fromResponse(error.response);
  }
}

AppFailure _fromResponse(Response<dynamic>? response) {
  final status = response?.statusCode;
  final headerRequestId = response?.headers.value(requestIdHeader);
  final body = response?.data;
  final envelope = body is Map<String, dynamic> ? body['error'] : null;

  if (envelope is Map<String, dynamic>) {
    final code = AppErrorCode.fromWire(envelope['code'] as String?);
    return AppFailure(
      code: code == AppErrorCode.unknown ? _fromStatus(status) : code,
      message: envelope['message'] as String?,
      statusCode: status,
      requestId: envelope['requestId'] as String? ?? headerRequestId,
      details: _details(envelope['details']),
    );
  }

  return AppFailure(code: _fromStatus(status), statusCode: status, requestId: headerRequestId);
}

List<FieldIssue> _details(Object? raw) {
  if (raw is! List) return const [];
  return [
    for (final item in raw)
      if (item is Map<String, dynamic> && item['path'] is String && item['message'] is String)
        FieldIssue(path: item['path'] as String, message: item['message'] as String),
  ];
}

/// Fallback when the body is not an envelope (e.g. a gateway error page).
AppErrorCode _fromStatus(int? status) {
  return switch (status) {
    400 => AppErrorCode.badRequest,
    401 => AppErrorCode.unauthorized,
    403 => AppErrorCode.forbidden,
    404 => AppErrorCode.notFound,
    409 => AppErrorCode.conflict,
    422 => AppErrorCode.validationError,
    429 => AppErrorCode.rateLimited,
    final int s when s >= 500 => AppErrorCode.internalError,
    _ => AppErrorCode.unknown,
  };
}

/// Runs [request] and rethrows dio failures as [AppFailure]. Every repository wraps its calls
/// with this so no `DioException` ever reaches presentation code.
Future<T> guardRequest<T>(Future<T> Function() request) async {
  try {
    return await request();
  } on DioException catch (error) {
    throw mapDioException(error);
  }
}

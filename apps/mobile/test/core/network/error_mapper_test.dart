import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/error_mapper.dart';

final _options = RequestOptions(path: '/x');

DioException _badResponse(int status, Object? data, {String? headerRequestId}) => DioException(
  requestOptions: _options,
  type: DioExceptionType.badResponse,
  response: Response<dynamic>(
    requestOptions: _options,
    statusCode: status,
    data: data,
    headers: Headers.fromMap({
      if (headerRequestId != null) requestIdHeader: [headerRequestId],
    }),
  ),
);

void main() {
  group('mapDioException', () {
    test('network errors and timeouts map to network', () {
      for (final type in [
        DioExceptionType.connectionError,
        DioExceptionType.connectionTimeout,
        DioExceptionType.sendTimeout,
        DioExceptionType.receiveTimeout,
        DioExceptionType.transformTimeout,
        DioExceptionType.unknown,
        DioExceptionType.cancel,
      ]) {
        final failure = mapDioException(DioException(requestOptions: _options, type: type));
        expect(failure.code, AppErrorCode.network, reason: type.name);
        expect(failure.statusCode, isNull);
      }
    });

    test('4xx envelope maps code, message, request id and details', () {
      final failure = mapDioException(
        _badResponse(400, {
          'error': {
            'code': 'VALIDATION_ERROR',
            'message': 'Invalid body',
            'requestId': 'req-1',
            'details': [
              {'path': 'email', 'message': 'Invalid email'},
              {'path': 1, 'message': 'ignored: path is not a string'},
            ],
          },
        }),
      );

      expect(failure.code, AppErrorCode.validationError);
      expect(failure.message, 'Invalid body');
      expect(failure.statusCode, 400);
      expect(failure.requestId, 'req-1');
      expect(failure.details, hasLength(1));
      expect(failure.details.single.path, 'email');
      expect(failure.details.single.message, 'Invalid email');
    });

    test('every API error code is recognised', () {
      const wire = {
        'UNAUTHORIZED': AppErrorCode.unauthorized,
        'FORBIDDEN': AppErrorCode.forbidden,
        'NOT_FOUND': AppErrorCode.notFound,
        'CONFLICT': AppErrorCode.conflict,
        'RATE_LIMITED': AppErrorCode.rateLimited,
        'BAD_REQUEST': AppErrorCode.badRequest,
        'INTERNAL_ERROR': AppErrorCode.internalError,
      };
      for (final entry in wire.entries) {
        final failure = mapDioException(
          _badResponse(418, {
            'error': {'code': entry.key, 'message': 'm', 'requestId': 'r'},
          }),
        );
        expect(failure.code, entry.value, reason: entry.key);
      }
    });

    test('unknown envelope code falls back to the HTTP status', () {
      final failure = mapDioException(
        _badResponse(409, {
          'error': {'code': 'SLOT_TAKEN_V2', 'message': 'm', 'requestId': 'r'},
        }),
      );
      expect(failure.code, AppErrorCode.conflict);
    });

    test('envelope without request id uses the response header', () {
      final failure = mapDioException(
        _badResponse(404, {
          'error': {'code': 'NOT_FOUND', 'message': 'gone'},
        }, headerRequestId: 'hdr-1'),
      );
      expect(failure.requestId, 'hdr-1');
      expect(failure.details, isEmpty);
    });

    test('5xx without an envelope maps to internalError with the header request id', () {
      final failure = mapDioException(
        _badResponse(502, '<html>Bad gateway</html>', headerRequestId: 'hdr-2'),
      );
      expect(failure.code, AppErrorCode.internalError);
      expect(failure.statusCode, 502);
      expect(failure.requestId, 'hdr-2');
    });

    test('non-envelope 4xx maps by status', () {
      const expected = {
        400: AppErrorCode.badRequest,
        401: AppErrorCode.unauthorized,
        403: AppErrorCode.forbidden,
        404: AppErrorCode.notFound,
        409: AppErrorCode.conflict,
        422: AppErrorCode.validationError,
        429: AppErrorCode.rateLimited,
        418: AppErrorCode.unknown,
      };
      for (final entry in expected.entries) {
        expect(mapDioException(_badResponse(entry.key, null)).code, entry.value);
      }
    });

    test('a response on an unknown-type error is still read', () {
      final failure = mapDioException(
        DioException(
          requestOptions: _options,
          response: Response<dynamic>(requestOptions: _options, statusCode: 500),
        ),
      );
      expect(failure.code, AppErrorCode.internalError);
    });
  });

  group('guardRequest', () {
    test('returns the value on success', () async {
      expect(await guardRequest(() async => 7), 7);
    });

    test('rethrows dio failures as AppFailure', () async {
      await expectLater(
        guardRequest<void>(
          () =>
              throw DioException(requestOptions: _options, type: DioExceptionType.connectionError),
        ),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.network)),
      );
    });
  });
}

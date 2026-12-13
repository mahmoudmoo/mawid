import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';

void main() {
  test('fromWire maps API codes and degrades unknown values', () {
    expect(AppErrorCode.fromWire('NOT_FOUND'), AppErrorCode.notFound);
    expect(AppErrorCode.fromWire('SERVICE_BUSY'), AppErrorCode.serviceBusy);
    expect(AppErrorCode.fromWire('SOMETHING_NEW'), AppErrorCode.unknown);
    expect(AppErrorCode.fromWire(null), AppErrorCode.unknown);
  });

  test('client-only codes have no wire value', () {
    expect(AppErrorCode.network.wireValue, isNull);
    expect(AppErrorCode.unknown.wireValue, isNull);
  });

  test('diagnostics lists status, code, raw message and request id, skipping what is absent', () {
    expect(
      const AppFailure(
        code: AppErrorCode.googleTokenInvalid,
        statusCode: 401,
        message: 'wrong audience',
        requestId: 'r-9',
      ).diagnostics,
      'HTTP 401 · GOOGLE_TOKEN_INVALID · wrong audience · request r-9',
    );
    expect(
      const AppFailure(
        code: AppErrorCode.googleMisconfigured,
        message: 'google.canceled: [16] Account reauth failed.',
      ).diagnostics,
      'googleMisconfigured · google.canceled: [16] Account reauth failed.',
    );
    expect(const AppFailure(code: AppErrorCode.network, message: '').diagnostics, 'network');
  });

  test('toString carries the diagnostic fields', () {
    const failure = AppFailure(
      code: AppErrorCode.conflict,
      statusCode: 409,
      requestId: 'r-1',
      message: 'taken',
    );
    expect(failure.toString(), contains('conflict'));
    expect(failure.toString(), contains('r-1'));
  });
}

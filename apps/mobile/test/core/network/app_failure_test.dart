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

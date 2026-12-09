import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/health/domain/health_response.dart';

void main() {
  test('round-trips the GET /health body', () {
    final json = {'status': 'ok', 'version': 'abc123', 'uptime': 12.5};
    final health = HealthResponse.fromJson(json);

    expect(health, const HealthResponse(status: 'ok', version: 'abc123', uptime: 12.5));
    expect(health.toJson(), json);
  });
}

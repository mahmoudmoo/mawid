import 'package:mawid/features/health/domain/health_response.dart';

/// Reads the API's liveness endpoint. Throws `AppFailure` on any error.
// An interface keeps presentation independent of dio and lets tests fake the data layer.
// ignore: one_member_abstracts
abstract interface class HealthRepository {
  Future<HealthResponse> fetch();
}

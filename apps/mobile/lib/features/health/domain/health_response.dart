import 'package:freezed_annotation/freezed_annotation.dart';

part 'health_response.freezed.dart';
part 'health_response.g.dart';

/// Body of `GET /health`; mirrors `HealthResponseSchema` in `packages/shared/src/health.ts`.
@freezed
abstract class HealthResponse with _$HealthResponse {
  const factory HealthResponse({
    required String status,
    required String version,
    required num uptime,
  }) = _HealthResponse;

  factory HealthResponse.fromJson(Map<String, dynamic> json) => _$HealthResponseFromJson(json);
}

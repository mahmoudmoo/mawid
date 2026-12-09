import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/features/health/data/dio_health_repository.dart';
import 'package:mawid/features/health/domain/health_response.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'health_providers.g.dart';

/// Latest `GET /health` result for the debug API-status screen. Auto-disposed so reopening the
/// screen always asks the server again.
@riverpod
Future<HealthResponse> health(Ref ref) => ref.watch(healthRepositoryProvider).fetch();

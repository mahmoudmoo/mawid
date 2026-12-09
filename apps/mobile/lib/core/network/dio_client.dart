import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/core/network/request_id.dart';

/// Adds a fresh `x-request-id` to every request so a failure the user reports (we show the id)
/// can be matched to the API's structured logs.
class RequestIdInterceptor extends Interceptor {
  RequestIdInterceptor({String Function()? idGenerator})
    : _idGenerator = idGenerator ?? newRequestId;

  final String Function() _idGenerator;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    options.headers.putIfAbsent(requestIdHeader, _idGenerator);
    handler.next(options);
  }
}

/// Builds the app's single HTTP client.
///
/// [authInterceptors] is the slot MAW-8 fills with the bearer-token / refresh interceptor; it
/// runs after the request id is set so retried requests keep their correlation id.
Dio createDio({required String baseUrl, List<Interceptor> authInterceptors = const []}) {
  final dio = Dio(
    BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 20),
      headers: {'accept': 'application/json'},
    ),
  );
  dio.interceptors
    ..add(RequestIdInterceptor())
    ..addAll(authInterceptors);
  return dio;
}

/// Interceptors that attach credentials. Empty until auth lands (MAW-8 overrides this).
final authInterceptorsProvider = Provider<List<Interceptor>>((ref) => const []);

/// The configured API client, shared by every repository.
final dioProvider = Provider<Dio>((ref) {
  final dio = createDio(baseUrl: Env.apiUrl, authInterceptors: ref.watch(authInterceptorsProvider));
  ref.onDispose(dio.close);
  return dio;
});

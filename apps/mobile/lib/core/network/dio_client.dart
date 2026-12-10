import 'package:dio/dio.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/core/network/request_id.dart';

/// Header that selects the API's session mode; `mobile` = bearer tokens in the JSON body and
/// never a cookie (ADR 0003).
const clientHeader = 'x-client';
const mobileClient = 'mobile';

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

/// Builds an HTTP client for the API.
///
/// [authInterceptors] (bearer token / refresh) run after the request id is set so retried
/// requests keep their correlation id. The app's shared client is `dioProvider`
/// (`api_client.dart`).
Dio createDio({required String baseUrl, List<Interceptor> authInterceptors = const []}) {
  final dio = Dio(
    BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 20),
      headers: {'accept': 'application/json', clientHeader: mobileClient},
    ),
  );
  dio.interceptors
    ..add(RequestIdInterceptor())
    ..addAll(authInterceptors);
  return dio;
}

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/network/auth_interceptor.dart';
import 'package:mawid/core/network/dio_client.dart';
import 'package:mawid/core/network/streaming_adapter.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';

/// The app's authenticated API client, shared by every repository. The only place the network
/// layer knows about the session: it bears the access token and refreshes it on 401.
final dioProvider = Provider<Dio>((ref) {
  late final Dio dio;
  dio = createDio(
    baseUrl: Env.apiUrl,
    authInterceptors: [
      AuthInterceptor(
        authority: () => ref.read(authNotifierProvider.notifier),
        retry: (options) => dio.fetch<dynamic>(options),
      ),
    ],
  );
  ref.onDispose(dio.close);
  return dio;
});

/// The client for streamed answers (the assistant's Server-Sent Events). Same interceptors as
/// [dioProvider]; on the web it swaps dio's XHR adapter, which buffers whole bodies, for `fetch`.
/// Separate so the regular client keeps dio's well-trodden adapter for everything else.
final streamingDioProvider = Provider<Dio>((ref) {
  late final Dio dio;
  dio = createDio(
    baseUrl: Env.apiUrl,
    authInterceptors: [
      AuthInterceptor(
        authority: () => ref.read(authNotifierProvider.notifier),
        retry: (options) => dio.fetch<dynamic>(options),
      ),
    ],
  );
  if (createStreamingAdapter() case final adapter?) dio.httpClientAdapter = adapter;
  ref.onDispose(dio.close);
  return dio;
});

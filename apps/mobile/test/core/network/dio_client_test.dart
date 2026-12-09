import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/network/dio_client.dart';
import 'package:mawid/core/network/error_mapper.dart';

/// Captures outgoing requests and answers `{}` without touching the network.
class _RecordingAdapter implements HttpClientAdapter {
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return ResponseBody.fromString(
      jsonEncode(<String, Object>{}),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _MarkerInterceptor extends Interceptor {
  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    options.headers['authorization'] = 'Bearer test';
    handler.next(options);
  }
}

void main() {
  test('createDio sets base URL, JSON accept header and timeouts', () {
    final dio = createDio(baseUrl: 'http://api.test');
    expect(dio.options.baseUrl, 'http://api.test');
    expect(dio.options.headers['accept'], 'application/json');
    expect(dio.options.connectTimeout, const Duration(seconds: 10));
  });

  test('every request gets an x-request-id, then auth interceptors run', () async {
    final adapter = _RecordingAdapter();
    final dio = createDio(baseUrl: 'http://api.test', authInterceptors: [_MarkerInterceptor()])
      ..httpClientAdapter = adapter;

    await dio.get<void>('/a');
    await dio.get<void>('/b');

    final ids = adapter.requests.map((r) => r.headers[requestIdHeader]).toList();
    expect(ids, everyElement(isA<String>()));
    expect(ids.toSet(), hasLength(2));
    expect(adapter.requests.first.headers['authorization'], 'Bearer test');
  });

  test('an explicit request id is kept (retries reuse their id)', () async {
    final adapter = _RecordingAdapter();
    final dio =
        Dio()
          ..interceptors.add(RequestIdInterceptor(idGenerator: () => 'generated'))
          ..httpClientAdapter = adapter;

    await dio.get<void>('http://api.test/a', options: Options(headers: {requestIdHeader: 'given'}));
    await dio.get<void>('http://api.test/b');

    expect(adapter.requests[0].headers[requestIdHeader], 'given');
    expect(adapter.requests[1].headers[requestIdHeader], 'generated');
  });

  test('dioProvider uses API_URL and the auth interceptor slot', () {
    final marker = _MarkerInterceptor();
    final container = ProviderContainer(
      overrides: [
        authInterceptorsProvider.overrideWithValue([marker]),
      ],
    );
    addTearDown(container.dispose);

    final dio = container.read(dioProvider);
    expect(dio.options.baseUrl, Env.apiUrl);
    expect(dio.interceptors, contains(marker));
  });

  test('the default auth slot is empty until sign-in exists', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    expect(container.read(authInterceptorsProvider), isEmpty);
  });
}

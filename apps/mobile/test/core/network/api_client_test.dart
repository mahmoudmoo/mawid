import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/dio_client.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/core/storage/secure_store.dart';
import 'package:mawid/features/auth/data/dio_auth_repository.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';

import '../../helpers/fakes.dart';

/// The bearer / refresh behaviour of the shared client, exercised end to end through the real
/// interceptor and the real auth notifier (only HTTP and the auth API are faked).
void main() {
  late FakeAuthRepository repository;
  late MemorySecureStore store;
  late ProviderContainer container;
  late ScriptedAdapter adapter;
  late Dio dio;

  /// Access tokens the fake API still accepts.
  late Set<String> validTokens;

  setUp(() async {
    repository =
        FakeAuthRepository()
          ..loginResult = makeSession()
          ..refreshResult = makeSession(access: 'access-2', refresh: 'refresh-2');
    store = MemorySecureStore();
    validTokens = {'access-1'};
    container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(repository),
        secureStoreProvider.overrideWithValue(store),
      ],
    );
    addTearDown(container.dispose);

    adapter = ScriptedAdapter((options) async {
      final header = options.headers['authorization'] as String?;
      final token = header?.replaceFirst('Bearer ', '');
      if (token != null && validTokens.contains(token)) return const Reply(200, {'ok': true});
      return Reply(401, errorJson('UNAUTHORIZED'));
    });
    dio = container.read(dioProvider)..httpClientAdapter = adapter;
    await container.read(authNotifierProvider.future);
  });

  Future<void> signIn() =>
      container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'pw');

  test('uses API_URL and marks every request as the mobile client', () {
    expect(dio.options.baseUrl, Env.apiUrl);
    expect(dio.options.headers[clientHeader], mobileClient);
  });

  test('signed out: no Authorization header is sent', () async {
    await expectLater(dio.get<void>('/public'), throwsA(isA<DioException>()));
    expect(adapter.requests.single.headers.containsKey('authorization'), isFalse);
  });

  test('signed in: attaches the access token', () async {
    await signIn();
    await dio.get<void>('/me');
    expect(adapter.requests.single.headers['authorization'], 'Bearer access-1');
  });

  test('a 401 refreshes once and retries with the new token (same request id)', () async {
    await signIn();
    validTokens = {'access-2'};

    final response = await dio.get<Map<String, dynamic>>('/me');

    expect(response.data, {'ok': true});
    expect(repository.refreshCount, 1);
    expect(adapter.requests.map((r) => r.headers['authorization']), [
      'Bearer access-1',
      'Bearer access-2',
    ]);
    expect(
      adapter.requests[0].headers[requestIdHeader],
      adapter.requests[1].headers[requestIdHeader],
    );
  });

  test('three parallel 401s trigger a single refresh (single-flight)', () async {
    await signIn();
    validTokens = {'access-2'};
    final refreshGate = Completer<void>();
    repository.gate = refreshGate.future;

    final calls = Future.wait([dio.get<void>('/a'), dio.get<void>('/b'), dio.get<void>('/c')]);
    await Future<void>.delayed(const Duration(milliseconds: 50));
    refreshGate.complete();
    final responses = await calls;

    expect(responses.map((r) => r.statusCode), everyElement(200));
    expect(repository.refreshCount, 1);
    expect(adapter.requests, hasLength(6));
  });

  test('a request that 401s after another already refreshed reuses the new token', () async {
    await signIn();
    validTokens = {'access-2'};
    final slow = Completer<void>();
    final slowAdapter = ScriptedAdapter((options) async {
      final token = (options.headers['authorization'] as String?)?.replaceFirst('Bearer ', '');
      if (options.path == '/slow' && token == 'access-1') await slow.future;
      return validTokens.contains(token)
          ? const Reply(200, {'ok': true})
          : Reply(401, errorJson('UNAUTHORIZED'));
    });
    dio.httpClientAdapter = slowAdapter;

    final slowCall = dio.get<void>('/slow');
    await dio.get<void>('/fast'); // 401 -> refresh -> retry succeeds
    slow.complete();
    await slowCall;

    expect(repository.refreshCount, 1);
  });

  test('a second 401 after a successful refresh fails instead of looping', () async {
    await signIn();
    validTokens = {};

    await expectLater(
      dio.get<void>('/me'),
      throwsA(isA<DioException>().having((e) => e.response?.statusCode, 'status', 401)),
    );

    expect(repository.refreshCount, 1);
    expect(adapter.requests, hasLength(2));
  });

  test('a failed refresh logs the user out and surfaces the 401', () async {
    await signIn();
    validTokens = {};
    repository.refreshFailure = const AppFailureStub().expired;

    await expectLater(dio.get<void>('/me'), throwsA(isA<DioException>()));

    expect(container.read(authNotifierProvider).valueOrNull, isNull);
    expect(store.values, isEmpty);
    expect(adapter.requests, hasLength(1));
  });

  test('a network failure during refresh keeps the session and surfaces the 401', () async {
    await signIn();
    validTokens = {};
    repository.refreshFailure = const AppFailureStub().offline;

    await expectLater(dio.get<void>('/me'), throwsA(isA<DioException>()));

    expect(container.read(authNotifierProvider).valueOrNull, isNotNull);
  });

  test('errors other than 401 pass through untouched', () async {
    await signIn();
    dio.httpClientAdapter = ScriptedAdapter((_) async => Reply(500, errorJson('INTERNAL_ERROR')));

    await expectLater(dio.get<void>('/me'), throwsA(isA<DioException>()));
    expect(repository.refreshCount, 0);
  });

  test('a 401 with no token sent (signed out) does not try to refresh', () async {
    await expectLater(dio.get<void>('/me'), throwsA(isA<DioException>()));
    expect(repository.refreshCount, 0);
  });

  test('the streaming client bears the token and refreshes on 401 like the shared one', () async {
    final streaming = container.read(streamingDioProvider)..httpClientAdapter = adapter;
    expect(streaming, isNot(same(dio)));
    expect(streaming.options.baseUrl, Env.apiUrl);
    expect(streaming.options.headers[clientHeader], mobileClient);
    await signIn();
    validTokens = {'access-2'};

    await streaming.get<void>('/me');

    expect(repository.refreshCount, 1);
    expect(adapter.requests.map((r) => r.headers['authorization']), [
      'Bearer access-1',
      'Bearer access-2',
    ]);
  });
}

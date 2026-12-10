import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/domain/auth_repository.dart';
import 'package:mawid/features/auth/domain/session.dart';

export 'memory_secure_store.dart';

AuthUser makeUser({UserRole role = UserRole.patient, String fullName = 'Youssef Ali'}) =>
    AuthUser(id: 'u-1', fullName: fullName, email: 'youssef@example.com', role: role);

Session makeSession({
  UserRole role = UserRole.patient,
  String access = 'access-1',
  String refresh = 'refresh-1',
  String fullName = 'Youssef Ali',
}) => Session(
  user: makeUser(role: role, fullName: fullName),
  accessToken: access,
  refreshToken: refresh,
);

/// Scriptable [AuthRepository]. Each call records its arguments; set a `*Result` or `*Failure`
/// to control the answer. [gate] holds every call until completed (to test loading states).
class FakeAuthRepository implements AuthRepository {
  Session? loginResult;
  Session? signupResult;
  Session? refreshResult;
  AppFailure? loginFailure;
  AppFailure? signupFailure;
  AppFailure? refreshFailure;
  AppFailure? logoutFailure;

  Future<void>? gate;

  final List<String> calls = [];
  final List<Map<String, String>> signups = [];
  int refreshCount = 0;

  @override
  Future<Session> login({required String email, required String password}) async {
    calls.add('login:$email:$password');
    await gate;
    if (loginFailure != null) throw loginFailure!;
    return loginResult ?? makeSession();
  }

  @override
  Future<Session> signup({
    required String fullName,
    required String email,
    required String password,
    required String locale,
  }) async {
    calls.add('signup:$email');
    signups.add({'fullName': fullName, 'email': email, 'password': password, 'locale': locale});
    await gate;
    if (signupFailure != null) throw signupFailure!;
    return signupResult ?? makeSession();
  }

  @override
  Future<Session> refresh(String refreshToken) async {
    calls.add('refresh:$refreshToken');
    refreshCount++;
    await gate;
    if (refreshFailure != null) throw refreshFailure!;
    return refreshResult ??
        makeSession(access: 'access-$refreshCount', refresh: 'refresh-$refreshCount');
  }

  @override
  Future<void> logout(String refreshToken) async {
    calls.add('logout:$refreshToken');
    if (logoutFailure != null) throw logoutFailure!;
  }

  @override
  Future<AuthUser> me(String accessToken) async {
    calls.add('me:$accessToken');
    return makeUser();
  }
}

/// A scripted HTTP answer for [ScriptedAdapter].
class Reply {
  const Reply(this.status, [this.body]);

  final int status;
  final Object? body;
}

/// Answers requests from a function, recording them. No network involved.
class ScriptedAdapter implements HttpClientAdapter {
  ScriptedAdapter(this.respond);

  final Future<Reply> Function(RequestOptions options) respond;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    // Snapshot: a retried request reuses (and mutates) the same options object.
    requests.add(options.copyWith(headers: Map<String, dynamic>.of(options.headers)));
    final reply = await respond(options);
    return ResponseBody.fromString(
      jsonEncode(reply.body ?? <String, Object>{}),
      reply.status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// The API's session JSON in mobile mode.
Map<String, Object> sessionJson({
  String role = 'PATIENT',
  String access = 'access-1',
  String refresh = 'refresh-1',
}) => {
  'user': {
    'id': 'u-1',
    'fullName': 'Youssef Ali',
    'email': 'youssef@example.com',
    'phone': null,
    'role': role,
    'clinicId': null,
    'locale': 'en',
  },
  'accessToken': access,
  'refreshToken': refresh,
  'expiresIn': 900,
};

Map<String, Object> errorJson(String code) => {
  'error': {'code': code, 'message': 'x', 'requestId': 'req-1'},
};

/// Canned failures, to keep test bodies short.
class AppFailureStub {
  const AppFailureStub();

  AppFailure get expired => const AppFailure(code: AppErrorCode.sessionExpired);
  AppFailure get offline => const AppFailure(code: AppErrorCode.network);
}

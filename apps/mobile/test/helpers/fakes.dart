import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/data/google_auth_client.dart';
import 'package:mawid/features/auth/domain/auth_repository.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/domain/time_off_repository.dart';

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
  Session? googleResult;
  AppFailure? googleFailure;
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
  Future<Session> google({required String idToken, required String locale}) async {
    calls.add('google:$idToken:$locale');
    await gate;
    if (googleFailure != null) throw googleFailure!;
    return googleResult ?? makeSession();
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

/// Scriptable [GoogleAuthClient]: no Google, no plugin. [nextToken] is what the account picker
/// "returns" (`null` = the user cancelled); [signInFailure] makes it fail instead. On the web
/// shape ([supportsButtonTap] false) tests push tokens with [emitToken] / [emitError].
class FakeGoogleAuthClient implements GoogleAuthClient {
  FakeGoogleAuthClient({this.isEnabled = true, this.supportsButtonTap = true});

  @override
  final bool isEnabled;

  @override
  final bool supportsButtonTap;

  String? nextToken = 'google-id-token';
  AppFailure? signInFailure;
  int signInCount = 0;
  int signOutCount = 0;
  final _tokens = StreamController<String>.broadcast();

  @override
  Future<String?> signIn() async {
    signInCount++;
    if (signInFailure != null) throw signInFailure!;
    return nextToken;
  }

  @override
  Stream<String> get idTokens => _tokens.stream;

  void emitToken(String token) => _tokens.add(token);

  void emitError(Object error) => _tokens.addError(error);

  @override
  Widget webButton({required String locale}) =>
      Text('web-google-button:$locale', key: const Key('google-web-button'));

  @override
  Future<void> signOut() async => signOutCount++;
}

/// A scriptable repository that keeps the list in memory, like the server would.
class FakeTimeOffRepository implements TimeOffRepository {
  FakeTimeOffRepository({List<TimeOffBlock>? blocks, List<TimeOffDay>? days})
    : blocks = blocks ?? [],
      daysResult = days ?? defaultTimeOffDays();

  final List<TimeOffBlock> blocks;
  List<TimeOffDay> daysResult;
  AppFailure? listFailure;
  AppFailure? blockFailure;
  int affected = 0;
  final List<Map<String, String?>> blockCalls = [];
  final List<String> unblocked = [];

  @override
  Future<List<TimeOffBlock>> list() async {
    if (listFailure != null) throw listFailure!;
    return List.of(blocks);
  }

  @override
  Future<List<TimeOffDay>> days() async => daysResult;

  @override
  Future<BlockResult> block({
    required String startsAt,
    required String endsAt,
    String? reason,
  }) async {
    if (blockFailure != null) throw blockFailure!;
    blockCalls.add({'startsAt': startsAt, 'endsAt': endsAt, 'reason': reason});
    blocks.add(
      TimeOffBlock(
        id: 'new-${blocks.length}',
        start: WallTime.parse(startsAt),
        end: WallTime.parse(endsAt),
        reason: reason == null || reason.isEmpty ? null : reason,
      ),
    );
    return BlockResult(affectedBookings: affected);
  }

  @override
  Future<void> unblock(String id) async {
    unblocked.add(id);
    blocks.removeWhere((b) => b.id == id);
  }
}

/// 2026-12-12 (Saturday) is closed; 13 (Sunday) and 14 (Monday) are open, all at +02:00.
List<TimeOffDay> defaultTimeOffDays() => [
  const TimeOffDay(date: '2026-12-12', weekday: 6, offset: '+02:00', open: false),
  const TimeOffDay(date: '2026-12-13', weekday: 0, offset: '+02:00', open: true),
  const TimeOffDay(date: '2026-12-14', weekday: 1, offset: '+02:00', open: true),
];

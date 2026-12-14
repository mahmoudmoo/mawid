import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/dio_client.dart';
import 'package:mawid/features/auth/data/dio_auth_repository.dart';
import 'package:mawid/features/auth/domain/session.dart';

import '../../../helpers/fakes.dart';

void main() {
  late ScriptedAdapter adapter;
  late DioAuthRepository repository;
  late Reply reply;

  setUp(() {
    reply = Reply(200, sessionJson());
    adapter = ScriptedAdapter((_) async => reply);
    repository = DioAuthRepository(
      createDio(baseUrl: 'http://api.test')..httpClientAdapter = adapter,
    );
  });

  RequestOptions lastRequest() => adapter.requests.last;

  group('demo', () {
    test('demo posts the role in bearer mode and parses the session', () async {
      final session = await repository.demo(role: 'PATIENT');

      expect(lastRequest().method, 'POST');
      expect(lastRequest().path, '/auth/demo');
      expect(lastRequest().data, {'role': 'PATIENT'});
      expect(lastRequest().headers[clientHeader], mobileClient);
      expect(session.accessToken, 'access-1');
    });

    test('demo maps the 404 of a deployment without demo mode', () async {
      reply = Reply(404, errorJson('NOT_FOUND'));

      await expectLater(
        repository.demo(role: 'DOCTOR'),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.notFound)),
      );
    });

    test('demoEnabled is true on 200 and false on 404 or a network failure', () async {
      reply = const Reply(200, {'enabled': true});
      expect(await repository.demoEnabled(), isTrue);
      expect(lastRequest().path, '/auth/demo');

      reply = Reply(404, errorJson('NOT_FOUND'));
      expect(await repository.demoEnabled(), isFalse);

      adapter = ScriptedAdapter((_) async => throw DioException(requestOptions: RequestOptions()));
      repository = DioAuthRepository(
        createDio(baseUrl: 'http://api.test')..httpClientAdapter = adapter,
      );
      expect(await repository.demoEnabled(), isFalse);
    });
  });

  group('login', () {
    test('posts credentials in bearer mode and parses the session', () async {
      final session = await repository.login(email: 'a@b.co', password: 'secret');

      expect(lastRequest().method, 'POST');
      expect(lastRequest().path, '/auth/login');
      expect(lastRequest().data, {'email': 'a@b.co', 'password': 'secret'});
      expect(lastRequest().headers[clientHeader], mobileClient);
      expect(session.accessToken, 'access-1');
    });

    test('maps INVALID_CREDENTIALS', () async {
      reply = Reply(401, errorJson('INVALID_CREDENTIALS'));
      await expectLater(
        repository.login(email: 'a@b.co', password: 'x'),
        throwsA(
          isA<AppFailure>()
              .having((f) => f.code, 'code', AppErrorCode.invalidCredentials)
              .having((f) => f.requestId, 'requestId', 'req-1'),
        ),
      );
    });

    test('maps a malformed success body to an AppFailure', () async {
      reply = const Reply(200, {'nope': true});
      await expectLater(
        repository.login(email: 'a@b.co', password: 'x'),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
      );
    });
  });

  group('signup', () {
    test('posts the profile and locale', () async {
      reply = Reply(201, sessionJson());
      await repository.signup(
        fullName: 'Youssef Ali',
        email: 'a@b.co',
        password: 'longenough',
        locale: 'ar',
      );

      expect(lastRequest().path, '/auth/signup');
      expect(lastRequest().data, {
        'fullName': 'Youssef Ali',
        'email': 'a@b.co',
        'password': 'longenough',
        'locale': 'ar',
      });
    });

    test('maps EMAIL_TAKEN', () async {
      reply = Reply(409, errorJson('EMAIL_TAKEN'));
      await expectLater(
        repository.signup(
          fullName: 'Youssef Ali',
          email: 'a@b.co',
          password: 'longenough',
          locale: 'en',
        ),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.emailTaken)),
      );
    });
  });

  group('google', () {
    test('posts the ID token and locale in bearer mode and parses the session', () async {
      final session = await repository.google(idToken: 'id-token', locale: 'ar');

      expect(lastRequest().path, '/auth/google');
      expect(lastRequest().data, {'idToken': 'id-token', 'locale': 'ar'});
      expect(lastRequest().headers[clientHeader], mobileClient);
      expect(session.accessToken, 'access-1');
    });

    for (final (status, wire, code) in [
      (401, 'GOOGLE_TOKEN_INVALID', AppErrorCode.googleTokenInvalid),
      (403, 'GOOGLE_EMAIL_UNVERIFIED', AppErrorCode.googleEmailUnverified),
      (503, 'GOOGLE_SIGN_IN_DISABLED', AppErrorCode.googleSignInDisabled),
    ]) {
      test('maps $wire', () async {
        reply = Reply(status, errorJson(wire));
        await expectLater(
          repository.google(idToken: 'x', locale: 'en'),
          throwsA(isA<AppFailure>().having((f) => f.code, 'code', code)),
        );
      });
    }
  });

  group('refresh', () {
    test('sends the refresh token in the body', () async {
      final session = await repository.refresh('r-old');
      expect(lastRequest().path, '/auth/refresh');
      expect(lastRequest().data, {'refreshToken': 'r-old'});
      expect(session.refreshToken, 'refresh-1');
    });

    test('maps SESSION_EXPIRED', () async {
      reply = Reply(401, errorJson('SESSION_EXPIRED'));
      await expectLater(
        repository.refresh('r'),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.sessionExpired)),
      );
    });
  });

  group('logout', () {
    test('posts the refresh token', () async {
      reply = const Reply(204);
      await repository.logout('r-1');
      expect(lastRequest().path, '/auth/logout');
      expect(lastRequest().data, {'refreshToken': 'r-1'});
    });

    test('surfaces failures as AppFailure', () async {
      reply = Reply(500, errorJson('INTERNAL_ERROR'));
      await expectLater(repository.logout('r'), throwsA(isA<AppFailure>()));
    });
  });

  group('me', () {
    test('sends the given access token and parses the user', () async {
      reply = Reply(200, sessionJson()['user']! as Map<String, Object?>);
      final user = await repository.me('tok');
      expect(lastRequest().path, '/me');
      expect(lastRequest().headers['authorization'], 'Bearer tok');
      expect(user.role, UserRole.patient);
    });

    test('rejects a malformed user', () async {
      reply = const Reply(200, {'id': 1});
      await expectLater(repository.me('tok'), throwsA(isA<AppFailure>()));
    });
  });

  test('network failure maps to AppErrorCode.network', () async {
    final dio = createDio(baseUrl: 'http://api.test')
      ..httpClientAdapter = ScriptedAdapter((options) async {
        throw DioException(requestOptions: options, type: DioExceptionType.connectionError);
      });
    await expectLater(
      DioAuthRepository(dio).login(email: 'a@b.co', password: 'x'),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.network)),
    );
  });

  test('the provider wires the auth client', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    expect(container.read(authRepositoryProvider), isA<DioAuthRepository>());
    expect(container.read(authDioProvider).options.headers[clientHeader], mobileClient);
  });
}

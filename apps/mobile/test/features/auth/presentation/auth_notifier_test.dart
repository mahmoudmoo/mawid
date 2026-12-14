import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/storage/secure_store.dart';
import 'package:mawid/features/auth/data/dio_auth_repository.dart';
import 'package:mawid/features/auth/data/google_auth_client.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';

import '../../../helpers/fakes.dart';

class _ThrowingStore extends MemorySecureStore {
  @override
  Future<String?> read(String key) => throw StateError('keystore unavailable');
}

void main() {
  late FakeAuthRepository repository;
  late MemorySecureStore store;
  late FakeGoogleAuthClient google;

  ProviderContainer containerWith({SecureStore? secureStore}) {
    final container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(repository),
        secureStoreProvider.overrideWithValue(secureStore ?? store),
        googleAuthClientProvider.overrideWithValue(google),
      ],
    );
    addTearDown(container.dispose);
    return container;
  }

  setUp(() {
    repository = FakeAuthRepository();
    store = MemorySecureStore();
    google = FakeGoogleAuthClient();
  });

  group('restore at start-up', () {
    test('no stored token: signed out, no network call', () async {
      final container = containerWith();

      expect(container.read(authNotifierProvider).isLoading, isTrue);
      expect(await container.read(authNotifierProvider.future), isNull);
      expect(repository.calls, isEmpty);
    });

    test('a stored token is exchanged for a session and the rotated token is saved', () async {
      store.values[refreshTokenKey] = 'stored';
      repository.refreshResult = makeSession(role: UserRole.doctor, access: 'a2', refresh: 'r2');
      final container = containerWith();

      final session = await container.read(authNotifierProvider.future);

      expect(repository.calls, ['refresh:stored']);
      expect(session?.role, UserRole.doctor);
      expect(store.values[refreshTokenKey], 'r2');
      expect(container.read(authNotifierProvider.notifier).accessToken, 'a2');
    });

    test('a token the server rejects is discarded', () async {
      store.values[refreshTokenKey] = 'stale';
      repository.refreshFailure = const AppFailure(code: AppErrorCode.sessionExpired);
      final container = containerWith();

      expect(await container.read(authNotifierProvider.future), isNull);
      expect(store.values, isEmpty);
    });

    test('offline at launch keeps the token for the next launch', () async {
      store.values[refreshTokenKey] = 'stored';
      repository.refreshFailure = const AppFailure(code: AppErrorCode.network);
      final container = containerWith();

      expect(await container.read(authNotifierProvider.future), isNull);
      expect(store.values[refreshTokenKey], 'stored');
    });

    test('an unreadable keystore means signed out, not a crash', () async {
      final container = containerWith(secureStore: _ThrowingStore());
      expect(await container.read(authNotifierProvider.future), isNull);
    });
  });

  group('signIn / signUp', () {
    test('signIn stores the refresh token and exposes the session', () async {
      repository.loginResult = makeSession(refresh: 'r-login');
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'pw');

      expect(repository.calls.last, 'login:a@b.co:pw');
      expect(container.read(authNotifierProvider).valueOrNull?.role, UserRole.patient);
      expect(store.values[refreshTokenKey], 'r-login');
    });

    test('signIn never goes through loading (the form must not be replaced by a splash)', () async {
      final container = containerWith();
      await container.read(authNotifierProvider.future);
      final states = <bool>[];
      container.listen(authNotifierProvider, (_, next) => states.add(next.isLoading));

      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'pw');

      expect(states, everyElement(isFalse));
    });

    test('a failed signIn throws and leaves the user signed out', () async {
      repository.loginFailure = const AppFailure(code: AppErrorCode.invalidCredentials);
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await expectLater(
        container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x'),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.invalidCredentials)),
      );
      expect(container.read(authNotifierProvider).valueOrNull, isNull);
      expect(store.values, isEmpty);
    });

    test('signUp sends the profile and signs in', () async {
      repository.signupResult = makeSession(refresh: 'r-new');
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await container
          .read(authNotifierProvider.notifier)
          .signUp(fullName: 'Youssef Ali', email: 'a@b.co', password: 'longenough', locale: 'ar');

      expect(repository.signups.single['locale'], 'ar');
      expect(container.read(authNotifierProvider).valueOrNull, isNotNull);
      expect(store.values[refreshTokenKey], 'r-new');
    });

    test('signInDemo signs in by role and stores the session like any other sign-in', () async {
      repository.demoResult = makeSession(refresh: 'demo-refresh');
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await container.read(authNotifierProvider.notifier).signInDemo(role: 'DOCTOR');

      expect(repository.calls, ['demo:DOCTOR']);
      expect(container.read(authNotifierProvider).valueOrNull?.refreshToken, 'demo-refresh');
      expect(store.values[refreshTokenKey], 'demo-refresh');
    });

    test('signInDemo leaves the user signed out when the API refuses', () async {
      repository.demoFailure = const AppFailure(code: AppErrorCode.notFound);
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await expectLater(
        container.read(authNotifierProvider.notifier).signInDemo(role: 'PATIENT'),
        throwsA(isA<AppFailure>()),
      );

      expect(container.read(authNotifierProvider).valueOrNull, isNull);
      expect(store.values[refreshTokenKey], isNull);
    });

    test('demoModeProvider follows the API probe', () async {
      repository.demoOn = true;
      final container = containerWith();

      expect(await container.read(demoModeProvider.future), isTrue);
    });

    test('signInWithGoogle exchanges the ID token and stores the session', () async {
      repository.googleResult = makeSession(refresh: 'g-refresh');
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await container
          .read(authNotifierProvider.notifier)
          .signInWithGoogle(idToken: 'id-token', locale: 'ar');

      expect(repository.calls, ['google:id-token:ar']);
      expect(container.read(authNotifierProvider).valueOrNull?.refreshToken, 'g-refresh');
      expect(store.values[refreshTokenKey], 'g-refresh');
    });

    test('a rejected Google token throws and leaves the user signed out', () async {
      repository.googleFailure = const AppFailure(code: AppErrorCode.googleTokenInvalid);
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await expectLater(
        container
            .read(authNotifierProvider.notifier)
            .signInWithGoogle(idToken: 'bad', locale: 'en'),
        throwsA(isA<AppFailure>()),
      );
      expect(container.read(authNotifierProvider).valueOrNull, isNull);
      expect(store.values, isEmpty);
    });

    test('a failed signUp throws', () async {
      repository.signupFailure = const AppFailure(code: AppErrorCode.emailTaken);
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await expectLater(
        container
            .read(authNotifierProvider.notifier)
            .signUp(fullName: 'Youssef Ali', email: 'a@b.co', password: 'longenough', locale: 'en'),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.emailTaken)),
      );
    });
  });

  group('signOut', () {
    test('clears the session and the stored token, and revokes server-side', () async {
      repository.loginResult = makeSession(refresh: 'r-1');
      final container = containerWith();
      await container.read(authNotifierProvider.future);
      final notifier = container.read(authNotifierProvider.notifier);
      await notifier.signIn(email: 'a@b.co', password: 'pw');

      await notifier.signOut();

      expect(container.read(authNotifierProvider).valueOrNull, isNull);
      expect(store.values, isEmpty);
      expect(repository.calls.last, 'logout:r-1');
      expect(google.signOutCount, 1, reason: 'the Google account choice is forgotten too');
    });

    test('still signs out when revoking fails', () async {
      repository.logoutFailure = const AppFailure(code: AppErrorCode.network);
      final container = containerWith();
      await container.read(authNotifierProvider.future);
      final notifier = container.read(authNotifierProvider.notifier);
      await notifier.signIn(email: 'a@b.co', password: 'pw');

      await notifier.signOut();

      expect(container.read(authNotifierProvider).valueOrNull, isNull);
      expect(store.values, isEmpty);
    });

    test('signing out while signed out does not call the API', () async {
      final container = containerWith();
      await container.read(authNotifierProvider.future);

      await container.read(authNotifierProvider.notifier).signOut();

      expect(repository.calls, isEmpty);
    });
  });

  group('refreshAccessToken', () {
    Future<AuthNotifier> signedIn(ProviderContainer container) async {
      await container.read(authNotifierProvider.future);
      final notifier = container.read(authNotifierProvider.notifier);
      await notifier.signIn(email: 'a@b.co', password: 'pw');
      return notifier;
    }

    test('returns null when signed out', () async {
      final container = containerWith();
      await container.read(authNotifierProvider.future);
      expect(await container.read(authNotifierProvider.notifier).refreshAccessToken(), isNull);
    });

    test('rotates the tokens and keeps the user signed in', () async {
      repository.refreshResult = makeSession(access: 'a2', refresh: 'r2');
      final container = containerWith();
      final notifier = await signedIn(container);

      expect(await notifier.refreshAccessToken(), 'a2');
      expect(store.values[refreshTokenKey], 'r2');
    });

    test('concurrent callers share one refresh', () async {
      final container = containerWith();
      final notifier = await signedIn(container);

      final results = await Future.wait([
        notifier.refreshAccessToken(),
        notifier.refreshAccessToken(),
        notifier.refreshAccessToken(),
      ]);

      expect(repository.refreshCount, 1);
      expect(results.toSet(), hasLength(1));
    });

    test('a later refresh starts a new call once the first finished', () async {
      final container = containerWith();
      final notifier = await signedIn(container);

      await notifier.refreshAccessToken();
      await notifier.refreshAccessToken();

      expect(repository.refreshCount, 2);
    });

    test('a rejected refresh logs the user out', () async {
      repository.refreshFailure = const AppFailure(code: AppErrorCode.sessionExpired);
      final container = containerWith();
      final notifier = await signedIn(container);

      expect(await notifier.refreshAccessToken(), isNull);
      expect(container.read(authNotifierProvider).valueOrNull, isNull);
      expect(store.values, isEmpty);
    });

    test('a network failure keeps the session', () async {
      repository.refreshFailure = const AppFailure(code: AppErrorCode.network);
      final container = containerWith();
      final notifier = await signedIn(container);

      expect(await notifier.refreshAccessToken(), isNull);
      expect(container.read(authNotifierProvider).valueOrNull, isNotNull);
      expect(store.values[refreshTokenKey], isNotNull);
    });
  });
}

import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/data/google_auth_client.dart';
import 'package:mocktail/mocktail.dart';

class _MockGoogleSignIn extends Mock implements GoogleSignIn {}

class _MockAccount extends Mock implements GoogleSignInAccount {}

GoogleSignInAccount _account(String? idToken) {
  final account = _MockAccount();
  when(() => account.authentication).thenReturn(GoogleSignInAuthentication(idToken: idToken));
  return account;
}

void main() {
  const webClientId = '123-web.apps.googleusercontent.com';
  late _MockGoogleSignIn plugin;
  late StreamController<GoogleSignInAuthenticationEvent> events;

  setUp(() {
    plugin = _MockGoogleSignIn();
    events = StreamController<GoogleSignInAuthenticationEvent>.broadcast();
    when(
      () => plugin.initialize(
        clientId: any(named: 'clientId'),
        serverClientId: any(named: 'serverClientId'),
      ),
    ).thenAnswer((_) async {});
    when(() => plugin.authenticationEvents).thenAnswer((_) => events.stream);
    when(() => plugin.signOut()).thenAnswer((_) async {});
  });

  tearDown(() => events.close());

  PluginGoogleAuthClient client({bool isWeb = false, String id = webClientId}) =>
      PluginGoogleAuthClient(webClientId: id, googleSignIn: plugin, isWeb: isWeb);

  group('configuration', () {
    test(
      'is disabled without a client id, and then never touches the plugin on sign-out',
      () async {
        final disabled = client(id: '  ');

        expect(disabled.isEnabled, isFalse);
        await disabled.signOut();
        verifyNever(() => plugin.signOut());
      },
    );

    test('Android taps its own button and passes the web client id as serverClientId', () async {
      when(() => plugin.authenticate()).thenAnswer((_) async => _account('id-token'));
      final android = client();

      expect(android.isEnabled, isTrue);
      expect(android.supportsButtonTap, isTrue);
      await android.signIn();
      await android.signIn();

      verify(() => plugin.initialize(serverClientId: webClientId)).called(1);
    });

    test('the web uses the web client id as clientId and Google draws the button', () async {
      final web = client(isWeb: true);

      expect(web.supportsButtonTap, isFalse);
      await web.signOut();

      verify(() => plugin.initialize(clientId: webClientId)).called(1);
      verify(() => plugin.signOut()).called(1);
    });

    test('the provider reads the build-time client id (empty in tests: disabled)', () {
      final container = ProviderContainer();
      addTearDown(container.dispose);

      expect(container.read(googleAuthClientProvider).isEnabled, isFalse);
    });
  });

  group('signIn (Android)', () {
    test('returns the ID token of the chosen account', () async {
      when(() => plugin.authenticate()).thenAnswer((_) async => _account('id-token'));

      expect(await client().signIn(), 'id-token');
    });

    test('returns null when the user dismisses the picker', () async {
      when(() => plugin.authenticate()).thenThrow(
        const GoogleSignInException(
          code: GoogleSignInExceptionCode.canceled,
          description: 'activity is cancelled by the user.',
        ),
      );

      expect(await client().signIn(), isNull);
    });

    test(
      'a cancel that Google raised after the account was picked is not silent (MAW-34)',
      () async {
        when(() => plugin.authenticate()).thenThrow(
          const GoogleSignInException(
            code: GoogleSignInExceptionCode.canceled,
            description: '[16] Account reauth failed.',
          ),
        );

        await expectLater(
          client().signIn(),
          throwsA(
            isA<AppFailure>()
                .having((f) => f.code, 'code', AppErrorCode.googleMisconfigured)
                .having(
                  (f) => f.message,
                  'message',
                  'google.canceled: [16] Account reauth failed.',
                ),
          ),
        );
      },
    );

    test('a cancel without any message is reported too', () async {
      when(
        () => plugin.authenticate(),
      ).thenThrow(const GoogleSignInException(code: GoogleSignInExceptionCode.canceled));

      await expectLater(
        client().signIn(),
        throwsA(
          isA<AppFailure>()
              .having((f) => f.code, 'code', AppErrorCode.googleMisconfigured)
              .having((f) => f.message, 'message', 'google.canceled: no description'),
        ),
      );
    });

    for (final (pluginCode, appCode) in [
      (GoogleSignInExceptionCode.clientConfigurationError, AppErrorCode.googleMisconfigured),
      (GoogleSignInExceptionCode.providerConfigurationError, AppErrorCode.googleMisconfigured),
      (GoogleSignInExceptionCode.interrupted, AppErrorCode.googleInterrupted),
      (GoogleSignInExceptionCode.uiUnavailable, AppErrorCode.googleUnavailable),
      (GoogleSignInExceptionCode.unknownError, AppErrorCode.googleUnavailable),
      (GoogleSignInExceptionCode.userMismatch, AppErrorCode.googleUnavailable),
    ]) {
      test('maps ${pluginCode.name} to ${appCode.name}, keeping the raw text', () async {
        when(
          () => plugin.authenticate(),
        ).thenThrow(GoogleSignInException(code: pluginCode, description: 'raw text'));

        await expectLater(
          client().signIn(),
          throwsA(
            isA<AppFailure>()
                .having((f) => f.code, 'code', appCode)
                .having((f) => f.message, 'message', 'google.${pluginCode.name}: raw text'),
          ),
        );
      });
    }

    test('a platform error outside the plugin contract becomes a visible failure', () async {
      when(
        () => plugin.authenticate(),
      ).thenThrow(PlatformException(code: 'channel-error', message: 'x' * 400));

      await expectLater(
        client().signIn(),
        throwsA(
          isA<AppFailure>()
              .having((f) => f.code, 'code', AppErrorCode.googleUnavailable)
              .having((f) => f.message, 'message', startsWith('PlatformException(channel-error'))
              .having((f) => f.message!.length, 'clipped length', 301),
        ),
      );
    });

    test('a failed initialise is reported as well', () async {
      when(
        () => plugin.initialize(
          clientId: any(named: 'clientId'),
          serverClientId: any(named: 'serverClientId'),
        ),
      ).thenThrow(
        const GoogleSignInException(
          code: GoogleSignInExceptionCode.providerConfigurationError,
          description: 'no provider dependencies found',
        ),
      );

      await expectLater(
        client().signIn(),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.googleMisconfigured)),
      );
    });

    test('an account without an ID token is a failure, not a silent success', () async {
      when(() => plugin.authenticate()).thenAnswer((_) async => _account(null));

      await expectLater(client().signIn(), throwsA(isA<AppFailure>()));
    });
  });

  group('idTokens (web)', () {
    test('emits the ID token of each sign-in and ignores sign-outs and cancellations', () async {
      final tokens = <String>[];
      final errors = <Object>[];
      final sub = client(isWeb: true).idTokens.listen(tokens.add, onError: errors.add);
      await pumpEventQueue();

      events
        ..add(GoogleSignInAuthenticationEventSignOut())
        ..addError(const GoogleSignInException(code: GoogleSignInExceptionCode.canceled))
        ..add(GoogleSignInAuthenticationEventSignIn(user: _account('web-token')));
      await pumpEventQueue();

      expect(tokens, ['web-token']);
      expect(errors, isEmpty);
      await sub.cancel();
    });

    test('reports real Google errors as AppFailures', () async {
      final errors = <Object>[];
      final sub = client(isWeb: true).idTokens.listen((_) {}, onError: errors.add);
      await pumpEventQueue();

      events.addError(const GoogleSignInException(code: GoogleSignInExceptionCode.unknownError));
      await pumpEventQueue();

      expect(errors.single, isA<AppFailure>());
      await sub.cancel();
    });
  });

  testWidgets('webButton shows a placeholder until initialised, then the platform button', (
    tester,
  ) async {
    final init = Completer<void>();
    when(
      () => plugin.initialize(
        clientId: any(named: 'clientId'),
        serverClientId: any(named: 'serverClientId'),
      ),
    ).thenAnswer((_) => init.future);

    await tester.pumpWidget(
      Directionality(
        textDirection: TextDirection.ltr,
        child: client(isWeb: true).webButton(locale: 'ar'),
      ),
    );
    expect(find.byType(SizedBox), findsOneWidget);

    init.complete();
    await tester.pumpAndSettle();
    // On the VM the web-only button compiles to an empty stub.
    expect(tester.takeException(), isNull);
  });

  test('isUserCancelMessage recognises only a user dismissal', () {
    expect(isUserCancelMessage('activity is cancelled by the user.'), isTrue);
    expect(isUserCancelMessage('Canceled by user'), isTrue);
    // What a dismissed picker actually reports on an Android 16 emulator (Play Services status 16).
    expect(isUserCancelMessage('[16] Cancelled by user.'), isTrue);
    expect(isUserCancelMessage('[16] Account reauth failed.'), isFalse);
    expect(isUserCancelMessage(''), isFalse);
    expect(isUserCancelMessage(null), isFalse);
  });

  test('a failed sign-out is swallowed', () async {
    when(() => plugin.signOut()).thenThrow(StateError('plugin gone'));

    await expectLater(client().signOut(), completes);
  });
}

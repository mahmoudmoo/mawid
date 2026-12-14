import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

void _phoneSize(WidgetTester tester) {
  tester.view
    ..physicalSize = const Size(412, 915)
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

Future<void> _type(WidgetTester tester, String key, String text) =>
    tester.enterText(find.byKey(Key(key)), text);

Future<void> _tap(WidgetTester tester, String key) async {
  await tester.tap(find.byKey(Key(key)));
  await tester.pumpAndSettle();
}

void main() {
  for (final (locale, rtl) in [(const Locale('en'), false), (const Locale('ar', 'EG'), true)]) {
    final l10n = lookupAppLocalizations(locale);

    group('login screen (${locale.languageCode})', () {
      late FakeAuthRepository repository;

      setUp(() => repository = FakeAuthRepository());

      Future<void> launch(WidgetTester tester) async {
        _phoneSize(tester);
        await tester.pumpMawidApp(deviceLocale: locale, auth: repository);
      }

      testWidgets('renders the design: logo, title, subtitle, Google, fields, actions', (
        tester,
      ) async {
        await launch(tester);

        expect(find.text(l10n.appTitle), findsOneWidget);
        expect(find.text(l10n.authSubtitleSignIn), findsOneWidget);
        expect(find.text(l10n.continueWithGoogle), findsOneWidget);
        expect(find.text(l10n.authOr), findsOneWidget);
        expect(find.text(l10n.fieldEmail), findsOneWidget);
        expect(find.text(l10n.fieldPassword), findsOneWidget);
        expect(find.text(l10n.signInAction), findsOneWidget);
        expect(find.text(l10n.switchToSignUp), findsOneWidget);
        expect(find.byKey(const Key('name-field')), findsNothing);
        expect(
          Directionality.of(tester.element(find.text(l10n.authSubtitleSignIn))),
          rtl ? TextDirection.rtl : TextDirection.ltr,
        );
      });

      group('demo mode', () {
        testWidgets('shows no demo buttons on a normal deployment', (tester) async {
          await launch(tester);

          expect(find.text(l10n.demoTitle), findsNothing);
          expect(find.byKey(const Key('demo-patient')), findsNothing);
        });

        testWidgets('shows the Patient and Doctor buttons when the API is in demo mode', (
          tester,
        ) async {
          repository.demoOn = true;
          await launch(tester);
          await tester.pumpAndSettle();

          expect(find.text(l10n.demoTitle), findsOneWidget);
          expect(find.text(l10n.demoPatient), findsOneWidget);
          expect(find.text(l10n.demoDoctor), findsOneWidget);
          expect(find.text(l10n.demoNote), findsOneWidget);
        });

        testWidgets('Try as Patient signs in as the demo patient and lands on Home', (
          tester,
        ) async {
          repository.demoOn = true;
          await launch(tester);
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.byKey(const Key('demo-patient')));

          await _tap(tester, 'demo-patient');

          expect(repository.calls, ['demo:PATIENT']);
          expect(find.text(l10n.homeTitle), findsOneWidget);
        });

        testWidgets('Try as Doctor signs in as the demo doctor', (tester) async {
          repository
            ..demoOn = true
            ..demoResult = makeSession(role: UserRole.doctor);
          await launch(tester);
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.byKey(const Key('demo-doctor')));

          await _tap(tester, 'demo-doctor');

          expect(repository.calls, ['demo:DOCTOR']);
          expect(find.byKey(const Key('today-header')), findsOneWidget);
        });

        testWidgets('a refused demo sign-in shows an error and stays on sign-in', (tester) async {
          repository
            ..demoOn = true
            ..demoFailure = const AppFailure(code: AppErrorCode.rateLimited);
          await launch(tester);
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.byKey(const Key('demo-patient')));

          await _tap(tester, 'demo-patient');

          expect(find.text(l10n.errorRateLimited), findsOneWidget);
          expect(find.text(l10n.signInAction), findsOneWidget);
        });
      });

      group('Continue with Google', () {
        late FakeGoogleAuthClient google;

        setUp(() => google = FakeGoogleAuthClient());

        Future<void> launchWithGoogle(WidgetTester tester) async {
          _phoneSize(tester);
          await tester.pumpMawidApp(deviceLocale: locale, auth: repository, google: google);
        }

        testWidgets('the Google button sends the ID token and the app language, then lands home', (
          tester,
        ) async {
          await launchWithGoogle(tester);

          await _tap(tester, 'google-button');

          expect(google.signInCount, 1);
          expect(repository.calls, ['google:google-id-token:${locale.languageCode}']);
          expect(find.text(l10n.homeTitle), findsOneWidget);
        });

        testWidgets('a cancelled Google picker shows no error banner and stays on sign-in', (
          tester,
        ) async {
          google.nextToken = null;
          await launchWithGoogle(tester);

          await _tap(tester, 'google-button');

          expect(find.byKey(const Key('error-banner')), findsNothing);
          expect(repository.calls, isEmpty);
          expect(find.text(l10n.signInAction), findsOneWidget);
          final button = tester.widget<OutlinedButton>(find.byKey(const Key('google-button')));
          expect(button.onPressed, isNotNull);
        });

        testWidgets('a Google-side failure shows a localized error', (tester) async {
          google.signInFailure = const AppFailure(code: AppErrorCode.googleUnavailable);
          await launchWithGoogle(tester);

          await _tap(tester, 'google-button');

          expect(find.byKey(const Key('error-banner')), findsOneWidget);
          expect(find.text(l10n.errorGoogleFailed), findsOneWidget);
        });

        for (final (code, message) in [
          (AppErrorCode.googleMisconfigured, l10n.errorGoogleMisconfigured),
          (AppErrorCode.googleInterrupted, l10n.errorGoogleInterrupted),
          (AppErrorCode.googleUnavailable, l10n.errorGoogleFailed),
        ]) {
          testWidgets('a device-side ${code.name} shows its message and the raw cause', (
            tester,
          ) async {
            google.signInFailure = AppFailure(
              code: code,
              message: 'google.canceled: [16] Account reauth failed.',
            );
            await launchWithGoogle(tester);

            await _tap(tester, 'google-button');

            expect(find.text(message), findsOneWidget);
            expect(
              find.text(
                l10n.errorDetails('${code.name} · google.canceled: [16] Account reauth failed.'),
              ),
              findsOneWidget,
            );
            expect(repository.calls, isEmpty);
          });
        }

        for (final (code, status, message) in [
          (AppErrorCode.googleTokenInvalid, 401, l10n.errorGoogleFailed),
          (AppErrorCode.googleEmailUnverified, 403, l10n.errorGoogleEmailUnverified),
          (AppErrorCode.conflict, 409, l10n.errorGeneric),
          (AppErrorCode.googleSignInDisabled, 503, l10n.errorGoogleDisabled),
          (AppErrorCode.network, null, l10n.errorNetwork),
        ]) {
          testWidgets(
            'an API ${code.wireValue ?? code.name} answer shows its message and details',
            (tester) async {
              repository.googleFailure = AppFailure(
                code: code,
                statusCode: status,
                message: 'server text',
                requestId: 'req-1',
              );
              await launchWithGoogle(tester);

              await _tap(tester, 'google-button');

              expect(find.text(message), findsOneWidget);
              final details = [
                if (status != null) 'HTTP $status',
                code.wireValue ?? code.name,
                'server text',
                'request req-1',
              ].join(' · ');
              expect(find.text(l10n.errorDetails(details)), findsOneWidget);
              expect(find.text(l10n.signInAction), findsOneWidget);
            },
          );
        }

        testWidgets('an unexpected exception is shown with its type, never swallowed', (
          tester,
        ) async {
          google.signInFailure = const FormatException('boom');
          await launchWithGoogle(tester);

          await _tap(tester, 'google-button');

          expect(find.text(l10n.errorGeneric), findsOneWidget);
          expect(
            find.text(l10n.errorDetails('FormatException: FormatException: boom')),
            findsOneWidget,
          );
        });

        testWidgets('the form is locked while Google sign-in runs', (tester) async {
          final gate = Completer<void>();
          repository.gate = gate.future;
          await launchWithGoogle(tester);

          await tester.tap(find.byKey(const Key('google-button')));
          await tester.pump();

          expect(
            tester.widget<OutlinedButton>(find.byKey(const Key('google-button'))).onPressed,
            isNull,
          );
          expect(tester.widget<FilledButton>(find.byKey(const Key('submit'))).onPressed, isNull);

          gate.complete();
          await tester.pumpAndSettle();
        });

        testWidgets('Google sign-in is hidden, with its divider, when not configured', (
          tester,
        ) async {
          google = FakeGoogleAuthClient(isEnabled: false);
          await launchWithGoogle(tester);

          expect(find.byKey(const Key('google-button')), findsNothing);
          expect(find.text(l10n.authOr), findsNothing);
          expect(find.byKey(const Key('submit')), findsOneWidget);
        });

        testWidgets("on the web Google's own button is shown and its tokens sign in", (
          tester,
        ) async {
          google = FakeGoogleAuthClient(supportsButtonTap: false);
          await launchWithGoogle(tester);

          expect(find.byKey(const Key('google-button')), findsNothing);
          expect(find.text('web-google-button:${locale.languageCode}'), findsOneWidget);

          google.emitToken('web-id-token');
          await tester.pumpAndSettle();

          expect(repository.calls, ['google:web-id-token:${locale.languageCode}']);
          expect(find.text(l10n.homeTitle), findsOneWidget);
        });

        testWidgets('a web Google error shows a localized banner', (tester) async {
          google = FakeGoogleAuthClient(supportsButtonTap: false);
          await launchWithGoogle(tester);

          google.emitError(const AppFailure(code: AppErrorCode.googleUnavailable));
          await tester.pumpAndSettle();

          expect(find.text(l10n.errorGoogleFailed), findsOneWidget);
        });
      });

      testWidgets('empty submit shows localized validation errors and does not call the API', (
        tester,
      ) async {
        await launch(tester);

        await _tap(tester, 'submit');

        expect(find.text(l10n.validationEmailRequired), findsOneWidget);
        expect(find.text(l10n.validationPasswordRequired), findsOneWidget);
        expect(repository.calls, isEmpty);
      });

      testWidgets('rejects a malformed email', (tester) async {
        await launch(tester);
        await _type(tester, 'email-field', 'not-an-email');
        await _type(tester, 'password-field', 'secret');

        await _tap(tester, 'submit');

        expect(find.text(l10n.validationEmailInvalid), findsOneWidget);
        expect(repository.calls, isEmpty);
      });

      testWidgets('the password can be shown and hidden', (tester) async {
        await launch(tester);
        bool obscured() =>
            tester
                .widget<EditableText>(
                  find.descendant(
                    of: find.byKey(const Key('password-field')),
                    matching: find.byType(EditableText),
                  ),
                )
                .obscureText;

        expect(obscured(), isTrue);
        await _tap(tester, 'toggle-password');
        expect(obscured(), isFalse);
        expect(find.byTooltip(l10n.hidePassword), findsOneWidget);
        await _tap(tester, 'toggle-password');
        expect(obscured(), isTrue);
      });

      testWidgets('switching to sign-up adds the name field and back removes it', (tester) async {
        await launch(tester);

        await _tap(tester, 'switch-mode');
        expect(find.byKey(const Key('name-field')), findsOneWidget);
        expect(find.text(l10n.authSubtitleSignUp), findsOneWidget);
        expect(find.text(l10n.signUpAction), findsOneWidget);
        expect(find.text(l10n.switchToSignIn), findsOneWidget);

        await _tap(tester, 'switch-mode');
        expect(find.byKey(const Key('name-field')), findsNothing);
        expect(find.text(l10n.signInAction), findsOneWidget);
      });

      testWidgets('sign-up validates name and the 8-character password policy', (tester) async {
        await launch(tester);
        await _tap(tester, 'switch-mode');
        await _type(tester, 'name-field', 'Y');
        await _type(tester, 'email-field', 'youssef@example.com');
        await _type(tester, 'password-field', 'short');

        await _tap(tester, 'submit');

        expect(find.text(l10n.validationNameRequired), findsOneWidget);
        expect(find.text(l10n.validationPasswordTooShort), findsOneWidget);
        expect(repository.calls, isEmpty);
      });

      testWidgets('sign-in only requires a password (no length rule)', (tester) async {
        await launch(tester);
        await _type(tester, 'email-field', 'youssef@example.com');
        await _type(tester, 'password-field', 'x');

        await _tap(tester, 'submit');

        expect(find.text(l10n.validationPasswordTooShort), findsNothing);
        expect(repository.calls, contains('login:youssef@example.com:x'));
      });

      testWidgets('shows a loading state while submitting and blocks double submits', (
        tester,
      ) async {
        final gate = Completer<void>();
        repository.gate = gate.future;
        await launch(tester);
        await _type(tester, 'email-field', 'youssef@example.com');
        await _type(tester, 'password-field', 'secret');

        await tester.tap(find.byKey(const Key('submit')));
        await tester.pump();

        expect(find.byKey(const Key('submit-progress')), findsOneWidget);
        expect(tester.widget<FilledButton>(find.byKey(const Key('submit'))).onPressed, isNull);
        expect(tester.widget<TextButton>(find.byKey(const Key('switch-mode'))).onPressed, isNull);

        gate.complete();
        await tester.pumpAndSettle();
        expect(repository.calls.where((c) => c.startsWith('login')), hasLength(1));
      });

      testWidgets('wrong credentials show a friendly banner and keep the input', (tester) async {
        repository.loginFailure = const AppFailure(code: AppErrorCode.invalidCredentials);
        await launch(tester);
        await _type(tester, 'email-field', 'youssef@example.com');
        await _type(tester, 'password-field', 'wrong-pass');

        await _tap(tester, 'submit');

        expect(find.byKey(const Key('error-banner')), findsOneWidget);
        expect(find.text(l10n.errorInvalidCredentials), findsOneWidget);
        // The user's own mistake: the friendly text is the whole story, no technical details.
        expect(find.byKey(const Key('error-details')), findsNothing);
        expect(
          tester.widget<TextFormField>(find.byKey(const Key('email-field'))).controller?.text,
          'youssef@example.com',
        );
        expect(find.byKey(const Key('submit-progress')), findsNothing);
      });

      testWidgets('network and unexpected failures are mapped to friendly text', (tester) async {
        repository.loginFailure = const AppFailure(code: AppErrorCode.network);
        await launch(tester);
        await _type(tester, 'email-field', 'youssef@example.com');
        await _type(tester, 'password-field', 'secret');

        await _tap(tester, 'submit');
        expect(find.text(l10n.errorNetwork), findsOneWidget);

        repository.loginFailure = const AppFailure(code: AppErrorCode.rateLimited);
        await _tap(tester, 'submit');
        expect(find.text(l10n.errorRateLimited), findsOneWidget);

        repository.loginFailure = const AppFailure(code: AppErrorCode.internalError);
        await _tap(tester, 'submit');
        expect(find.text(l10n.errorGeneric), findsOneWidget);
      });

      testWidgets('an already registered email is explained on sign-up', (tester) async {
        repository.signupFailure = const AppFailure(code: AppErrorCode.emailTaken);
        await launch(tester);
        await _tap(tester, 'switch-mode');
        await _type(tester, 'name-field', 'Youssef Ali');
        await _type(tester, 'email-field', 'youssef@example.com');
        await _type(tester, 'password-field', 'longenough');

        await _tap(tester, 'submit');

        expect(find.text(l10n.errorEmailTaken), findsOneWidget);
      });

      testWidgets('switching modes clears the error banner', (tester) async {
        repository.loginFailure = const AppFailure(code: AppErrorCode.invalidCredentials);
        await launch(tester);
        await _type(tester, 'email-field', 'youssef@example.com');
        await _type(tester, 'password-field', 'wrong-pass');
        await _tap(tester, 'submit');
        expect(find.byKey(const Key('error-banner')), findsOneWidget);

        await _tap(tester, 'switch-mode');

        expect(find.byKey(const Key('error-banner')), findsNothing);
      });

      testWidgets('a patient signs in and lands on Home', (tester) async {
        repository.loginResult = makeSession();
        await launch(tester);
        await _type(tester, 'email-field', ' Youssef@Example.com ');
        await _type(tester, 'password-field', 'secret');

        await _tap(tester, 'submit');

        expect(repository.calls, contains('login:Youssef@Example.com:secret'));
        expect(find.text(l10n.homeTitle), findsOneWidget);
      });

      testWidgets('a doctor signs in and lands on Today', (tester) async {
        repository.loginResult = makeSession(role: UserRole.doctor);
        await launch(tester);
        await _type(tester, 'email-field', 'doc@example.com');
        await _type(tester, 'password-field', 'secret');

        await _tap(tester, 'submit');

        expect(find.byKey(const Key('today-header')), findsOneWidget);
      });

      testWidgets('a clinic admin is told to use the web dashboard', (tester) async {
        repository.loginResult = makeSession(role: UserRole.clinicAdmin);
        await launch(tester);
        await _type(tester, 'email-field', 'admin@example.com');
        await _type(tester, 'password-field', 'secret');

        await _tap(tester, 'submit');

        expect(find.text(l10n.useWebTitle), findsOneWidget);
      });

      testWidgets('sign-up sends the app language and lands on patient Home', (tester) async {
        await launch(tester);
        await _tap(tester, 'switch-mode');
        await _type(tester, 'name-field', '  Youssef Ali ');
        await _type(tester, 'email-field', 'youssef@example.com');
        await _type(tester, 'password-field', 'longenough');

        await _tap(tester, 'submit');

        expect(repository.signups.single, {
          'fullName': 'Youssef Ali',
          'email': 'youssef@example.com',
          'password': 'longenough',
          'locale': locale.languageCode,
        });
        expect(find.text(l10n.homeTitle), findsOneWidget);
      });
    });
  }

  testWidgets('the session is stored in the keystore after sign-in', (tester) async {
    _phoneSize(tester);
    final store = MemorySecureStore();
    await tester.pumpMawidApp(store: store);
    await _type(tester, 'email-field', 'youssef@example.com');
    await _type(tester, 'password-field', 'secret');

    await _tap(tester, 'submit');

    expect(store.values[refreshTokenKey], 'refresh-1');
  });
}

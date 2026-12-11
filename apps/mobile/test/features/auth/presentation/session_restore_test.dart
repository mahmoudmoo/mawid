import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';

import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

void main() {
  testWidgets('a splash shows while the stored session is restored, then the role home', (
    tester,
  ) async {
    final gate = Completer<void>();
    final repository = FakeAuthRepository()..gate = gate.future;
    await tester.pumpMawidApp(signInAs: UserRole.doctor, auth: repository, settle: false);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.bySemanticsLabel('Loading'), findsOneWidget);

    gate.complete();
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('today-header')), findsOneWidget);
  });

  testWidgets('relaunching keeps the user signed in (token rotated and re-stored)', (tester) async {
    final store = MemorySecureStore();
    final repository = FakeAuthRepository()..loginResult = makeSession(refresh: 'r-login');

    // First launch: sign in.
    await tester.pumpMawidApp(auth: repository, store: store);
    await tester.enterText(find.byKey(const Key('email-field')), 'youssef@example.com');
    await tester.enterText(find.byKey(const Key('password-field')), 'secret');
    await tester.tap(find.byKey(const Key('submit')));
    await tester.pumpAndSettle();
    expect(find.text('Who do you want to see?'), findsOneWidget);
    expect(store.values[refreshTokenKey], 'r-login');

    // Kill the app, reopen with the same keystore.
    await tester.pumpWidget(const SizedBox());
    repository.refreshResult = makeSession(refresh: 'r-rotated');
    await tester.pumpMawidApp(auth: repository, store: store);

    expect(find.text('Who do you want to see?'), findsOneWidget);
    expect(repository.calls, contains('refresh:r-login'));
    expect(store.values[refreshTokenKey], 'r-rotated');
  });

  testWidgets('an expired stored session lands on sign-in and is wiped', (tester) async {
    final store = MemorySecureStore({refreshTokenKey: 'old'});
    final repository =
        FakeAuthRepository()..refreshFailure = const AppFailure(code: AppErrorCode.sessionExpired);

    await tester.pumpMawidApp(auth: repository, store: store);

    expect(find.byKey(const Key('submit')), findsOneWidget);
    expect(store.values, isEmpty);
  });
}

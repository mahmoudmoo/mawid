import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../support/pump_until.dart';

/// Page object for the sign-in / sign-up screen. Journeys read like prose
/// (`login.signIn(email, password)`) and a UI change touches this file, not every test.
class LoginRobot {
  LoginRobot(this.tester, this.locale);

  final WidgetTester tester;
  final Locale locale;

  AppLocalizations get _l10n => lookupAppLocalizations(locale);

  /// The sign-in screen is showing, in the robot's language and the matching direction.
  void expectSignIn() {
    final subtitle = find.text(_l10n.authSubtitleSignIn);
    expect(subtitle, findsOneWidget);
    expect(
      Directionality.of(tester.element(subtitle)),
      locale.languageCode == 'ar' ? TextDirection.rtl : TextDirection.ltr,
    );
  }

  Future<void> _fill(String key, String text) async {
    await tester.enterText(find.byKey(Key(key)), text);
  }

  /// Fills the form and submits; waits for the real API to answer (the app navigates on success).
  Future<void> signIn(String email, String password) async {
    await _fill('email-field', email);
    await _fill('password-field', password);
    await _submit();
  }

  /// Taps "Try the demo as … Patient/Doctor" (shown only when the API runs in demo mode).
  Future<void> tryDemoAs(String key) async {
    await pumpUntilFound(tester, find.byKey(Key(key)));
    await tester.ensureVisible(find.byKey(Key(key)));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key(key)));
    await tester.pump();
  }

  Future<void> switchToSignUp() async {
    await tester.tap(find.byKey(const Key('switch-mode')));
    await tester.pumpAndSettle();
  }

  Future<void> signUp({
    required String fullName,
    required String email,
    required String password,
  }) async {
    await _fill('name-field', fullName);
    await _fill('email-field', email);
    await _fill('password-field', password);
    await _submit();
  }

  Future<void> _submit() async {
    await tester.tap(find.byKey(const Key('submit')));
    await tester.pump();
  }

  /// Waits for the API to reject the attempt and the error banner to appear.
  Future<void> expectErrorBanner(String message) async {
    await pumpUntilFound(tester, find.byKey(const Key('error-banner')));
    expect(find.text(message), findsOneWidget);
  }
}

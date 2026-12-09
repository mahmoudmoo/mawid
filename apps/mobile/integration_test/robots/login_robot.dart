import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

/// Page object for the login screen. Journeys read like prose (`login.expectWelcome()`) and a
/// UI change touches this file, not every test. Add one robot per screen the same way.
class LoginRobot {
  LoginRobot(this.tester, this.locale);

  final WidgetTester tester;
  final Locale locale;

  AppLocalizations get _l10n => lookupAppLocalizations(locale);

  /// The heading is in the robot's language and the whole screen has the matching direction.
  void expectWelcome() {
    final heading = find.text(_l10n.loginTitle);
    expect(heading, findsOneWidget);
    expect(
      Directionality.of(tester.element(heading)),
      locale.languageCode == 'ar' ? TextDirection.rtl : TextDirection.ltr,
    );
  }

  Future<void> tapPreviewAsPatient() async {
    await tester.tap(find.byKey(const Key('preview-patient')));
    await tester.pumpAndSettle();
  }

  Future<void> tapPreviewAsDoctor() async {
    await tester.tap(find.byKey(const Key('preview-doctor')));
    await tester.pumpAndSettle();
  }
}

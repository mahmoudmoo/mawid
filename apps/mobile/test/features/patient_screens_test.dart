import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/patient/presentation/patient_screens.dart';

import '../helpers/pump_app.dart';

void main() {
  testWidgets('release builds hide the debug API status link', (tester) async {
    await tester.pumpLocalized(const PatientHomeScreen(showDebugTools: false));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('open-api-status')), findsNothing);
  });

  testWidgets('debug builds show the API status link', (tester) async {
    await tester.pumpLocalized(const PatientHomeScreen());
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.byKey(const Key('open-api-status')),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.byKey(const Key('open-api-status')), findsOneWidget);
  });

  testWidgets('placeholder copy is localized in Arabic', (tester) async {
    await tester.pumpLocalized(const PatientAssistantScreen(), locale: const Locale('ar'));
    expect(find.text('الشاشة دي جاية قريب.'), findsOneWidget);
    expect(find.widgetWithText(AppBar, 'المساعد'), findsOneWidget);
  });
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/patient/presentation/patient_screens.dart';

import '../helpers/pump_app.dart';

void main() {
  testWidgets('release builds hide the debug API status link', (tester) async {
    await tester.pumpLocalized(const PatientHomeScreen(showDebugTools: false));
    expect(find.byKey(const Key('open-api-status')), findsNothing);
    expect(find.text('This screen is coming soon.'), findsOneWidget);
  });

  testWidgets('placeholder copy is localized in Arabic', (tester) async {
    await tester.pumpLocalized(const PatientBookingsScreen(), locale: const Locale('ar'));
    expect(find.text('الشاشة دي جاية قريب.'), findsOneWidget);
    expect(find.widgetWithText(AppBar, 'حجوزاتي'), findsOneWidget);
  });
}

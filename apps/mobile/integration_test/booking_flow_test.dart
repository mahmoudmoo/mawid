import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

import 'robots/booking_robot.dart';
import 'robots/login_robot.dart';
import 'robots/shell_robot.dart';
import 'support/test_app.dart';

/// Seeded patient and the doctor the journey books (`apps/api/prisma/seed/demo-data.ts`).
const _patientEmail = 'youssef.ali@mawid.example';
const _seedPassword = String.fromEnvironment('SEED_PASSWORD', defaultValue: 'e2e-demo-placeholder');

/// Journey of MAW-15: Home, filter by specialty, open a doctor, pick the first free slot and
/// land on the Confirm route with it. Nothing is booked yet (MAW-16), so it can run repeatedly.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  for (final (locale, dentistry, doctor) in const [
    (Locale('en'), 'Dentistry', 'Dr. Ahmed Samir'),
    (Locale('ar', 'EG'), 'أسنان', 'د. أحمد سمير'),
  ]) {
    testWidgets('[${locale.languageCode}] a patient finds Dr. Ahmed and reaches Confirm', (
      tester,
    ) async {
      await TestApp.launch(tester, deviceLocale: locale);
      await LoginRobot(tester, locale).signIn(_patientEmail, _seedPassword);
      await ShellRobot(tester, locale).expectPatientHome();

      final booking = BookingRobot(tester, locale);
      await booking.filterBySpecialty(dentistry);
      await booking.openDoctor(doctor);
      final label = await booking.pickFirstFreeSlot();
      await booking.book();

      booking.expectConfirm(label);
    });
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mawid/features/booking/domain/booking.dart';

import 'robots/booking_robot.dart';
import 'robots/bookings_robot.dart';
import 'robots/login_robot.dart';
import 'robots/shell_robot.dart';
import 'support/test_app.dart';

/// Seeded patient and the doctor the journey books (`apps/api/prisma/seed/demo-data.ts`).
const _patientEmail = 'youssef.ali@mawid.example';
const _seedPassword = String.fromEnvironment('SEED_PASSWORD', defaultValue: 'e2e-demo-placeholder');

/// Journey of MAW-15 and MAW-16: find Dr. Ahmed, book a free slot, see it in Upcoming, move it
/// to another free slot, then cancel it and find it in Past as cancelled. It cancels at the end,
/// so it leaves the database as it found it and can run repeatedly. Both visits are on later
/// open days, so the 2-hour cancel window never depends on the time of day the suite runs.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  for (final (locale, dentistry, doctor) in const [
    (Locale('en'), 'Dentistry', 'Dr. Ahmed Samir'),
    (Locale('ar', 'EG'), 'أسنان', 'د. أحمد سمير'),
  ]) {
    testWidgets('[${locale.languageCode}] book, reschedule and cancel', (tester) async {
      final app = await TestApp.launch(tester, deviceLocale: locale);
      await LoginRobot(tester, locale).signIn(_patientEmail, _seedPassword);
      await ShellRobot(tester, locale).expectPatientHome();

      final booking = BookingRobot(tester, locale);
      await booking.filterBySpecialty(dentistry);
      await booking.openDoctor(doctor);
      final firstSlot = await booking.pickFreeSlotOnOpenDay(2);
      await booking.book();
      booking.expectConfirm(firstSlot);
      final code = await booking.confirm();

      final bookings = BookingsRobot(tester, locale, app.container);
      await bookings.openFromSuccess();
      final booked = await bookings.upcomingWithCode(code);
      expect(booked.startsAt, firstSlot);
      await bookings.expectUpcoming(booked);
      await bookings.expectSlotAvailable(booked.doctorId, firstSlot, free: false);

      await bookings.reschedule(booked);
      // The picker opens on the booked day, so a pick without touching the chips stays on it.
      booking.expectOpenedOnDayOf(booked.startsAt);
      final secondSlot = await booking.pickFreeSlotOnShownDay();
      expect(secondSlot.substring(0, 10), booked.startsAt.substring(0, 10));
      await bookings.submitReschedule();
      final moved = await bookings.upcomingStartingAt(secondSlot);
      expect(moved.id, isNot(booked.id));
      await bookings.expectMovedTo(booked, secondSlot);
      expect(moved.status, BookingStatus.confirmed);
      await bookings.expectUpcoming(moved);
      await bookings.expectSlotAvailable(moved.doctorId, firstSlot, free: true);
      await bookings.expectSlotAvailable(moved.doctorId, secondSlot, free: false);

      await bookings.cancel(moved);
      await bookings.expectCancelled(moved);
      await bookings.expectSlotAvailable(moved.doctorId, secondSlot, free: true);
    });
  }
}

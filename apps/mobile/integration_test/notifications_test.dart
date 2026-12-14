import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';

import 'robots/booking_robot.dart';
import 'robots/bookings_robot.dart';
import 'robots/login_robot.dart';
import 'robots/notifications_robot.dart';
import 'robots/shell_robot.dart';
import 'support/doctor_api.dart';
import 'support/test_app.dart';

/// Seeded patient and doctor (`apps/api/prisma/seed/demo-data.ts`).
const _patientEmail = 'youssef.ali@mawid.example';
const _doctorEmail = 'ahmed.samir@smilecare.example';
const _seedPassword = String.fromEnvironment('SEED_PASSWORD', defaultValue: 'e2e-demo-placeholder');

/// Journey of MAW-23: the patient books a visit; the doctor blocks that time; back in the app the
/// patient sees the bell's badge, opens the notification, lands on the flagged booking and
/// reschedules it, after which the flag is gone. It cancels the new visit and unblocks the time at
/// the end, so it leaves the database as it found it (the read notification stays, as history).
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  for (final (locale, dentistry, doctor) in const [
    (Locale('en'), 'Dentistry', 'Dr. Ahmed Samir'),
    (Locale('ar', 'EG'), 'أسنان', 'د. أحمد سمير'),
  ]) {
    testWidgets('[${locale.languageCode}] doctor blocks time, patient is told and reschedules', (
      tester,
    ) async {
      final app = await TestApp.launch(tester, deviceLocale: locale);
      await LoginRobot(tester, locale).signIn(_patientEmail, _seedPassword);
      await ShellRobot(tester, locale).expectPatientHome();

      // The patient books a visit two open days from now.
      final booking = BookingRobot(tester, locale);
      await booking.filterBySpecialty(dentistry);
      await booking.openDoctor(doctor);
      final slot = await booking.pickFreeSlotOnOpenDay(2);
      await booking.book();
      final code = await booking.confirm();
      final bookings = BookingsRobot(tester, locale, app.container);
      await bookings.openFromSuccess();
      final booked = await bookings.upcomingWithCode(code);
      expect(booked.needsReschedule, isFalse);

      final notifications = NotificationsRobot(tester, app.container);
      final shell = ShellRobot(tester, locale);
      await shell.goHome();
      final unreadBefore = await notifications.unreadCount();

      // The clinic side: the doctor blocks that time.
      final doctorApi = await DoctorApi.signIn(_doctorEmail, _seedPassword);
      final block = await doctorApi.block(slot, length: const Duration(minutes: 30));
      expect(block.affected, 1);

      try {
        // Back in the app: the badge shows one more unread.
        await notifications.returnToApp();
        expect(await notifications.unreadCount(), unreadBefore + 1);
        await shell.goHome();
        await notifications.expectBadge(unreadBefore + 1);

        await notifications.openBell();
        final notification = await notifications.newest();
        expect(notification.kind, NotificationKind.needsReschedule);
        expect(notification.bookingId, booked.id);
        expect(notification.isRead, isFalse);
        await notifications.open(notification);

        // The booking is flagged and offers Reschedule; moving it clears the flag.
        final flagged = await bookings.upcomingWithCode(code);
        expect(flagged.needsReschedule, isTrue);
        // The seeded patient has many visits: scroll to the card before looking at it.
        await bookings.expectUpcoming(flagged);
        expect(find.byKey(const Key('needs-reschedule')), findsWidgets);
        await bookings.reschedule(flagged);
        final newSlot = await booking.pickFreeSlotOnShownDay();
        expect(newSlot, isNot(slot));
        await bookings.submitReschedule();
        final moved = await bookings.upcomingStartingAt(newSlot);
        expect(moved.needsReschedule, isFalse);
        expect(moved.status, BookingStatus.confirmed);
        await bookings.expectMovedTo(flagged, newSlot);

        // Reading it took the badge back down.
        expect(await notifications.unreadCount(), unreadBefore);

        await bookings.cancel(moved);
        await bookings.expectCancelled(moved);
      } finally {
        await doctorApi.unblock(block.id);
      }
    });
  }
}

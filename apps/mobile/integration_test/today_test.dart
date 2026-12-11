import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';

import 'robots/login_robot.dart';
import 'robots/shell_robot.dart';
import 'robots/today_robot.dart';
import 'support/test_app.dart';

/// Seeded doctor (`apps/api/prisma/seed/demo-data.ts`). The password is whatever the database
/// was seeded with; `pnpm mobile:integration` passes it as `SEED_PASSWORD`.
const _doctorEmail = 'ahmed.samir@smilecare.example';
const _seedPassword = String.fromEnvironment('SEED_PASSWORD', defaultValue: 'e2e-demo-placeholder');

/// Journey of MAW-17: the seeded doctor opens Today, takes the first visit that has already
/// started, changes its mark and sees the tiles follow, then puts it back as it was.
///
/// What is on the list depends on the weekday and the hour the suite runs (the seed spreads
/// visits over the open days of the current week and the API refuses to mark a visit that has
/// not started), so the journey looks at today and then yesterday. It leaves the data as it
/// found it, so it can run repeatedly.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  for (final locale in const [Locale('en'), Locale('ar', 'EG')]) {
    testWidgets('[${locale.languageCode}] the doctor marks a started visit and undoes it', (
      tester,
    ) async {
      final app = await TestApp.launch(tester, deviceLocale: locale);
      await LoginRobot(tester, locale).signIn(_doctorEmail, _seedPassword);
      await ShellRobot(tester, locale).expectDoctorToday();

      final today = TodayRobot(tester, app.container);
      var offset = 0;
      var visits = await today.visitsOf(offset);
      var visit = today.firstMarkable(visits);
      if (visit == null) {
        offset = -1;
        visits = await today.visitsOf(offset);
        visit = today.firstMarkable(visits);
      }
      if (visit == null) {
        // E.g. Saturday morning: nothing today has started and yesterday (Friday) is closed.
        // Still check the screen came up with its tiles.
        await today.expectStats(statsOf(await today.visitsOf(0)));
        return;
      }

      await today.showDay(offset);
      await today.expectStats(statsOf(visits));

      // Move it away from its current mark, and see the tiles follow.
      final original = visit.status;
      final changed =
          original == BookingStatus.confirmed ? BookingStatus.attended : BookingStatus.confirmed;
      await today.mark(visit, changed);
      await today.expectStats(_replaced(visits, visit, changed));

      // Put it back.
      await today.mark(visit.withStatus(changed), original);
      await today.expectStats(statsOf(visits));
    });
  }
}

DayStats _replaced(List<DoctorBooking> visits, DoctorBooking visit, BookingStatus status) =>
    statsOf([for (final v in visits) v.id == visit.id ? v.withStatus(status) : v]);

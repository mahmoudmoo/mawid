import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/reminders/reminder_providers.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mawid/features/booking/data/dio_bookings_repository.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/features/patient/presentation/my_bookings_screen.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';

import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

const _slot = '2026-12-12T17:00:00+02:00';
const _confirmPath = '/patient/home/doctor/d1/confirm?startsAt=2026-12-12T17%3A00%3A00%2B02%3A00';

void main() {
  for (final locale in const [Locale('en'), Locale('ar')]) {
    final isAr = locale.languageCode == 'ar';
    final l10n = isAr ? AppLocalizationsAr() : AppLocalizationsEn();

    group('[${locale.languageCode}] booking flow', () {
      late FakeBookingsRepository bookings;
      late FakeAvailabilityRepository availability;
      late FakeLocalNotifications notifications;
      late ProviderContainer container;

      setUp(() {
        bookings = FakeBookingsRepository();
        availability = FakeAvailabilityRepository();
        notifications = FakeLocalNotifications(isSupported: false);
      });

      Future<void> open(WidgetTester tester, String location) async {
        tester.view
          ..physicalSize = const Size(800, 2000)
          ..devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        container = await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.patient,
          overrides: [
            bookingsRepositoryProvider.overrideWithValue(bookings),
            availabilityRepositoryProvider.overrideWithValue(availability),
            localNotificationsProvider.overrideWithValue(notifications),
          ],
        );
        container.read(routerProvider).go(location);
        await tester.pumpAndSettle();
      }

      Finder snack(String text) =>
          find.descendant(of: find.byType(SnackBar), matching: find.text(text));

      Future<void> tapKey(WidgetTester tester, String key) async {
        await tester.tap(find.byKey(Key(key)));
        await tester.pumpAndSettle();
      }

      group('confirm', () {
        testWidgets('shows the summary rows, the payment note and both buttons', (tester) async {
          await open(tester, _confirmPath);

          expect(find.text(l10n.confirmTitle), findsOneWidget);
          expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsOneWidget);
          expect(find.text(isAr ? 'أسنان' : 'Dentistry'), findsOneWidget);
          expect(find.byKey(const Key('confirm-day')), findsOneWidget);
          expect(
            tester.widget<Text>(find.byKey(const Key('confirm-time'))).data,
            l10n.clock(17 * 60),
          );
          expect(find.text(l10n.feeEgp(300)), findsOneWidget);
          expect(find.text(l10n.confirmPaymentNote), findsOneWidget);
          expect(find.text(l10n.confirmAction), findsOneWidget);
          expect(find.text(l10n.confirmChangeTime), findsOneWidget);
          expect(
            Directionality.of(tester.element(find.byKey(const Key('confirm-button')))),
            isAr ? TextDirection.rtl : TextDirection.ltr,
          );
        });

        testWidgets('Confirm books, then the success screen shows the booking', (tester) async {
          await open(tester, _confirmPath);

          await tapKey(tester, 'confirm-button');

          expect(bookings.createKeys, hasLength(1));
          expect(bookings.bookings.single.startsAt, _slot);
          expect(find.byKey(const Key('booked-title')), findsOneWidget);
          expect(find.text(l10n.bookedTitle), findsWidgets);
          expect(find.text(l10n.bookedSubtitleNoReminders), findsOneWidget);
          expect(find.byKey(const Key('booked-code')), findsOneWidget);
          expect(
            tester.widget<Text>(find.byKey(const Key('booked-doctor'))).data,
            contains(defaultDoctors().first.name(locale.languageCode)),
          );
          expect(
            tester.widget<Text>(find.byKey(const Key('booked-when'))).data,
            l10n.whenLabel(makeSlot('2026-12-12', '17:00').time),
          );
          expect(snack(l10n.snackBooked), findsOneWidget);
        });

        testWidgets('the success screen links to My bookings and Home', (tester) async {
          await open(tester, _confirmPath);
          await tapKey(tester, 'confirm-button');

          await tapKey(tester, 'view-bookings-button');
          expect(find.text(l10n.bookingsUpcoming), findsOneWidget);
          expect(find.byKey(const Key('booking-when')), findsOneWidget);

          // The Home tab was reset: it does not keep the success screen behind the tab bar.
          await tester.tap(find.text(l10n.tabHome).last);
          await tester.pumpAndSettle();
          expect(find.byKey(const Key('booked-title')), findsNothing);
          await tester.tap(find.text(l10n.tabBookings).last);
          await tester.pumpAndSettle();

          container.read(routerProvider).go(AppRoutes.patientBooked('new-2100'));
          await tester.pumpAndSettle();
          // Reached without the booking in the navigation: it is looked up in the list.
          expect(find.byKey(const Key('booked-code')), findsOneWidget);
          await tapKey(tester, 'back-home-button');
          expect(find.text(l10n.doctorScreenTitle), findsNothing);
          expect(find.byKey(const Key('book-button')), findsNothing);
        });

        testWidgets('Change time goes back to the picker', (tester) async {
          await open(tester, _confirmPath);

          await tapKey(tester, 'change-time-button');

          expect(find.byKey(const Key('doctor-name')), findsOneWidget);
          expect(bookings.createKeys, isEmpty);
        });

        testWidgets('Confirm is disabled while the request is in flight', (tester) async {
          await open(tester, _confirmPath);
          bookings.gate = Future<void>.delayed(const Duration(seconds: 1));

          await tester.tap(find.byKey(const Key('confirm-button')));
          await tester.pump();

          expect(
            tester.widget<FilledButton>(find.byKey(const Key('confirm-button'))).onPressed,
            isNull,
          );
          expect(find.byType(CircularProgressIndicator), findsOneWidget);
          await tester.pumpAndSettle(const Duration(seconds: 2));
          expect(bookings.createKeys, hasLength(1));
        });

        testWidgets('SLOT_TAKEN shows the friendly message and returns to a fresh picker', (
          tester,
        ) async {
          await open(tester, _confirmPath);
          final callsBefore = availability.calls.length;
          bookings.nextWriteFailure = const AppFailure(code: AppErrorCode.slotTaken);

          await tapKey(tester, 'confirm-button');

          expect(snack(l10n.bookSlotTaken), findsOneWidget);
          expect(find.byKey(const Key('doctor-name')), findsOneWidget);
          expect(find.byKey(const Key('confirm-button')), findsNothing);
          expect(availability.calls.length, greaterThan(callsBefore));
          expect(bookings.bookings, isEmpty);
        });

        testWidgets('another failure keeps the screen and a retry reuses the key', (tester) async {
          await open(tester, _confirmPath);
          bookings.nextWriteFailure = const AppFailure(code: AppErrorCode.network);

          await tapKey(tester, 'confirm-button');
          expect(snack(l10n.errorNetwork), findsOneWidget);
          expect(find.byKey(const Key('confirm-button')), findsOneWidget);

          await tapKey(tester, 'confirm-button');
          expect(bookings.createKeys, hasLength(2));
          expect(bookings.createKeys.toSet(), hasLength(1));
          expect(find.byKey(const Key('booked-title')), findsOneWidget);
        });

        testWidgets('an unknown doctor shows retry', (tester) async {
          await open(tester, '/patient/home/doctor/nope/confirm?startsAt=$_slot');
          expect(find.text(l10n.retry), findsOneWidget);
        });
      });

      group('my bookings', () {
        testWidgets('lists upcoming with actions and past with pills', (tester) async {
          bookings.bookings.addAll([
            makeBooking(),
            makeBooking(
              id: 'b2',
              code: 'MW-2033',
              startsAt: '2026-12-14T18:00:00+02:00',
              source: BookingSource.agent,
              doctorId: 'd3',
              nameEn: 'Dr. Sara Nabil',
              nameAr: 'د. سارة نبيل',
            ),
            makeBooking(
              id: 'b3',
              code: 'MW-1900',
              startsAt: '2026-12-02T17:00:00+02:00',
              status: BookingStatus.attended,
            ),
            makeBooking(
              id: 'b4',
              code: 'MW-1901',
              startsAt: '2026-12-03T17:00:00+02:00',
              status: BookingStatus.cancelled,
            ),
            makeBooking(
              id: 'b5',
              code: 'MW-1902',
              startsAt: '2026-12-04T17:00:00+02:00',
              status: BookingStatus.noShow,
            ),
          ]);
          await open(tester, AppRoutes.patientBookings);

          expect(find.text(l10n.bookingsTitle), findsWidgets);
          expect(find.text(l10n.bookingsUpcoming), findsOneWidget);
          expect(find.text(l10n.bookingsPast), findsOneWidget);
          expect(find.text(l10n.bookingMeta(l10n.sourceApp, 'MW-2041')), findsOneWidget);
          expect(find.text(l10n.bookingMeta(l10n.sourceAgent, 'MW-2033')), findsOneWidget);
          expect(find.text(l10n.statusConfirmed), findsNWidgets(2));
          expect(find.text(l10n.statusAttended), findsOneWidget);
          expect(find.text(l10n.statusCancelled), findsOneWidget);
          expect(find.text(l10n.statusNoShow), findsOneWidget);
          expect(
            tester.widget<Text>(find.byKey(const Key('booking-when')).first).data,
            l10n.whenLabel(makeSlot('2026-12-12', '16:30').time),
          );
          expect(find.text(l10n.bookingsReminderNote), findsOneWidget);
          expect(find.byKey(const Key('reschedule-b1')), findsOneWidget);
          // A cancelled booking nobody moved keeps the Cancelled pill and has no "moved to" line.
          expect(find.text(l10n.statusRescheduled), findsNothing);
          expect(find.byKey(const Key('moved-to')), findsNothing);
        });

        testWidgets('the empty state sends the patient to find a doctor', (tester) async {
          await open(tester, AppRoutes.patientBookings);

          expect(find.byKey(const Key('bookings-empty')), findsOneWidget);
          expect(find.text(l10n.bookingsEmptyTitle), findsOneWidget);

          await tapKey(tester, 'find-doctor-button');
          expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsWidgets);
        });

        testWidgets('Cancel asks first; Keep it leaves the booking alone', (tester) async {
          bookings.bookings.add(makeBooking());
          await open(tester, AppRoutes.patientBookings);

          await tapKey(tester, 'cancel-b1');
          expect(find.text(l10n.bookingCancelQuestion), findsOneWidget);
          expect(find.byKey(const Key('reschedule-b1')), findsNothing);

          await tapKey(tester, 'cancel-keep');
          expect(find.text(l10n.bookingCancelQuestion), findsNothing);
          expect(bookings.cancelled, isEmpty);
          expect(find.byKey(const Key('reschedule-b1')), findsOneWidget);
        });

        testWidgets('confirming Cancel moves the booking to Past as cancelled', (tester) async {
          bookings.bookings.add(makeBooking());
          await open(tester, AppRoutes.patientBookings);

          await tapKey(tester, 'cancel-b1');
          await tapKey(tester, 'cancel-yes');

          expect(bookings.cancelled, ['b1']);
          expect(snack(l10n.snackCancelled), findsOneWidget);
          expect(find.byKey(const Key('bookings-empty')), findsOneWidget);
          expect(find.text(l10n.statusCancelled), findsOneWidget);
          expect(find.byKey(const Key('cancel-b1')), findsNothing);
        });

        testWidgets('inside the 2-hour window Cancel and Reschedule are disabled and explained', (
          tester,
        ) async {
          // Starts at 18:00 UTC; the test clock is 17:00 UTC.
          bookings.bookings.add(makeBooking(startsAt: '2026-12-10T20:00:00+02:00'));
          await open(tester, AppRoutes.patientBookings);

          expect(
            tester.widget<OutlinedButton>(find.byKey(const Key('cancel-b1'))).onPressed,
            isNull,
          );
          expect(
            tester.widget<OutlinedButton>(find.byKey(const Key('reschedule-b1'))).onPressed,
            isNull,
          );
          expect(find.text(l10n.bookingLocked), findsOneWidget);
        });

        testWidgets(
          'a server refusal (window closed meanwhile) is explained and the list reloads',
          (tester) async {
            bookings.bookings.add(makeBooking());
            await open(tester, AppRoutes.patientBookings);
            bookings.nextWriteFailure = const AppFailure(code: AppErrorCode.tooLateToCancel);
            final callsBefore = bookings.listCalls;

            await tapKey(tester, 'cancel-b1');
            await tapKey(tester, 'cancel-yes');

            expect(snack(l10n.errorTooLate), findsOneWidget);
            expect(bookings.listCalls, greaterThan(callsBefore));
            expect(bookings.cancelled, isEmpty);
          },
        );

        testWidgets('a booking the doctor can no longer honour says so', (tester) async {
          bookings.bookings.add(makeBooking(needsReschedule: true));
          await open(tester, AppRoutes.patientBookings);

          expect(find.byKey(const Key('needs-reschedule')), findsOneWidget);
        });

        testWidgets('pull to refresh reloads the lists', (tester) async {
          bookings.bookings.add(makeBooking());
          await open(tester, AppRoutes.patientBookings);
          final callsBefore = bookings.listCalls;

          await tester.drag(
            find.descendant(of: find.byType(MyBookingsScreen), matching: find.byType(ListView)),
            const Offset(0, 900),
          );
          await tester.pumpAndSettle();

          expect(bookings.listCalls, greaterThan(callsBefore));
        });

        testWidgets('a failed load shows retry, and retry recovers', (tester) async {
          bookings.listFailure = const AppFailure(code: AppErrorCode.network);
          await open(tester, AppRoutes.patientBookings);
          expect(find.text(l10n.errorNetwork), findsOneWidget);

          bookings.listFailure = null;
          await tester.tap(find.text(l10n.retry));
          await tester.pumpAndSettle();

          expect(find.byKey(const Key('bookings-empty')), findsOneWidget);
        });
      });

      group('reschedule', () {
        Future<void> pickSaturday(WidgetTester tester) async {
          await tester.tap(find.byKey(const Key('day-2026-12-12')));
          await tester.pumpAndSettle();
          await tester.tap(find.byKey(const Key('slot-2026-12-12T17:30:00+02:00')));
          await tester.pumpAndSettle();
        }

        testWidgets('Reschedule opens the doctor in reschedule mode and moves the booking', (
          tester,
        ) async {
          bookings.bookings.add(makeBooking(startsAt: '2026-12-13T16:00:00+02:00'));
          await open(tester, AppRoutes.patientBookings);

          await tapKey(tester, 'reschedule-b1');
          expect(find.text(l10n.rescheduleTitle), findsOneWidget);
          expect(find.byKey(const Key('doctor-name')), findsOneWidget);

          await pickSaturday(tester);
          final when = l10n.whenLabel(makeSlot('2026-12-12', '17:30').time);
          expect(find.text(l10n.rescheduleTo(when)), findsOneWidget);
          await tapKey(tester, 'book-button');

          expect(bookings.rescheduled.single, (id: 'b1', startsAt: '2026-12-12T17:30:00+02:00'));
          expect(snack(l10n.snackMoved(when)), findsOneWidget);
          expect(find.text(l10n.bookingsUpcoming), findsOneWidget);
          expect(find.byKey(const Key('booking-when')), findsOneWidget);
          expect(
            tester.widget<Text>(find.byKey(const Key('booking-when'))).data,
            l10n.whenLabel(makeSlot('2026-12-12', '17:30').time),
          );
        });

        testWidgets('opens on the booking own day and moves within that day', (tester) async {
          bookings.bookings.add(makeBooking(startsAt: '2026-12-13T16:00:00+02:00'));
          await open(tester, AppRoutes.patientBookings);

          await tapKey(tester, 'reschedule-b1');

          // The first bookable day is 10 Dec; the picker shows the booking's 13 Dec instead.
          expect(find.byKey(const Key('slot-2026-12-13T17:30:00+02:00')), findsOneWidget);
          expect(find.byKey(const Key('slot-2026-12-10T17:30:00+02:00')), findsNothing);
          // Its current time is marked and cannot be picked again.
          final current = find.byKey(const Key('slot-2026-12-13T16:00:00+02:00'));
          expect(tester.widget<InkWell>(current).onTap, isNull);
          expect(find.bySemanticsLabel(l10n.slotCurrent(l10n.clock(16 * 60))), findsOneWidget);

          await tester.tap(find.byKey(const Key('slot-2026-12-13T17:30:00+02:00')));
          await tester.pumpAndSettle();
          final when = l10n.whenLabel(makeSlot('2026-12-13', '17:30').time);
          expect(find.text(l10n.rescheduleTo(when)), findsOneWidget);
          await tapKey(tester, 'book-button');

          expect(bookings.rescheduled.single, (id: 'b1', startsAt: '2026-12-13T17:30:00+02:00'));
        });

        testWidgets('falls back to the first bookable day when the booking day is closed', (
          tester,
        ) async {
          // 11 Dec is a closed day in the fake availability.
          bookings.bookings.add(makeBooking(startsAt: '2026-12-11T16:00:00+02:00'));
          await open(tester, AppRoutes.patientBookings);

          await tapKey(tester, 'reschedule-b1');

          expect(find.byKey(const Key('slot-2026-12-10T17:30:00+02:00')), findsOneWidget);
        });

        testWidgets('the moved booking is labelled Rescheduled in Past, not Cancelled', (
          tester,
        ) async {
          bookings.bookings.add(makeBooking(startsAt: '2026-12-13T16:00:00+02:00'));
          await open(tester, AppRoutes.patientBookings);
          await tapKey(tester, 'reschedule-b1');
          await tester.tap(find.byKey(const Key('slot-2026-12-13T17:30:00+02:00')));
          await tester.pumpAndSettle();
          await tapKey(tester, 'book-button');
          await tester.pumpAndSettle();

          expect(find.text(l10n.statusRescheduled), findsOneWidget);
          expect(find.text(l10n.statusCancelled), findsNothing);
          expect(
            find.text(l10n.bookingMovedTo(l10n.whenLabel(makeSlot('2026-12-13', '17:30').time))),
            findsOneWidget,
          );
        });

        testWidgets('SLOT_TAKEN keeps the patient on the picker with fresh slots', (tester) async {
          bookings.bookings.add(makeBooking(startsAt: '2026-12-13T16:00:00+02:00'));
          await open(tester, AppRoutes.patientBookings);
          await tapKey(tester, 'reschedule-b1');
          await pickSaturday(tester);
          final callsBefore = availability.calls.length;
          bookings.nextWriteFailure = const AppFailure(code: AppErrorCode.slotTaken);

          await tapKey(tester, 'book-button');

          expect(snack(l10n.bookSlotTaken), findsOneWidget);
          expect(find.byKey(const Key('doctor-name')), findsOneWidget);
          expect(availability.calls.length, greaterThan(callsBefore));
          expect(
            tester.widget<FilledButton>(find.byKey(const Key('book-button'))).onPressed,
            isNull,
          );
          expect(bookings.rescheduled, isEmpty);
        });
      });

      group('reminders', () {
        setUp(() => notifications = FakeLocalNotifications());

        testWidgets('booking asks once, with a rationale, then schedules both reminders', (
          tester,
        ) async {
          await open(tester, _confirmPath);

          await tapKey(tester, 'confirm-button');

          expect(find.text(l10n.remindersRationaleTitle), findsOneWidget);
          expect(find.text(l10n.remindersRationaleBody), findsOneWidget);
          expect(notifications.permissionRequests, 0);
          await tapKey(tester, 'reminders-allow');

          expect(notifications.permissionRequests, 1);
          expect(find.text(l10n.bookedSubtitle), findsOneWidget);
          expect(notifications.scheduled, hasLength(2));
          final bodies = notifications.scheduled.values.map((r) => r.body);
          expect(
            bodies,
            contains(
              l10n.reminderBody24(
                defaultDoctors().first.name(locale.languageCode),
                l10n.whenLabel(makeSlot('2026-12-12', '17:00').time),
              ),
            ),
          );
        });

        testWidgets('Not now never triggers the system prompt and is not asked again', (
          tester,
        ) async {
          await open(tester, _confirmPath);
          await tapKey(tester, 'confirm-button');

          await tapKey(tester, 'reminders-not-now');
          expect(notifications.permissionRequests, 0);

          container.read(routerProvider).go(_confirmPath);
          await tester.pumpAndSettle();
          await tapKey(tester, 'confirm-button');
          expect(find.text(l10n.remindersRationaleTitle), findsNothing);
        });

        testWidgets('cancelling a booking removes its reminders', (tester) async {
          bookings.bookings.add(makeBooking());
          await open(tester, AppRoutes.patientBookings);
          expect(notifications.scheduled, hasLength(2));

          await tapKey(tester, 'cancel-b1');
          await tapKey(tester, 'cancel-yes');

          expect(notifications.scheduled, isEmpty);
        });
      });
    });
  }

  testWidgets('a confirm link without a slot shows the generic error and no actions', (
    tester,
  ) async {
    final container = await tester.pumpMawidApp(signInAs: UserRole.patient);
    container.read(routerProvider).go('/patient/home/doctor/d1/confirm');
    await tester.pumpAndSettle();

    expect(find.text(AppLocalizationsEn().errorGeneric), findsOneWidget);
    expect(find.byKey(const Key('confirm-button')), findsNothing);
  });

  testWidgets('the success screen without a known booking still offers the next steps', (
    tester,
  ) async {
    final container = await tester.pumpMawidApp(signInAs: UserRole.patient);
    container.read(routerProvider).go(AppRoutes.patientBooked('missing'));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('booked-title')), findsOneWidget);
    expect(find.byKey(const Key('booked-code')), findsNothing);
    expect(find.byKey(const Key('view-bookings-button')), findsOneWidget);
  });
}

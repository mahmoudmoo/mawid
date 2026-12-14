import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/booking/data/dio_bookings_repository.dart';
import 'package:mawid/features/notifications/data/dio_notifications_repository.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';

import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

void main() {
  for (final locale in const [Locale('en'), Locale('ar')]) {
    final isAr = locale.languageCode == 'ar';
    final l10n = isAr ? AppLocalizationsAr() : AppLocalizationsEn();

    group('[${locale.languageCode}] notifications', () {
      late FakeNotificationsRepository notifications;
      late FakeBookingsRepository bookings;
      late ProviderContainer container;

      setUp(() {
        notifications = FakeNotificationsRepository();
        bookings = FakeBookingsRepository();
      });

      Future<void> open(WidgetTester tester, [String? location]) async {
        tester.view
          ..physicalSize = const Size(800, 2000)
          ..devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        container = await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.patient,
          overrides: [
            notificationsRepositoryProvider.overrideWithValue(notifications),
            bookingsRepositoryProvider.overrideWithValue(bookings),
          ],
        );
        if (location != null) {
          container.read(routerProvider).go(location);
          await tester.pumpAndSettle();
        }
      }

      Finder snack(String text) =>
          find.descendant(of: find.byType(SnackBar), matching: find.text(text));

      String title(AppNotification n) => n.title(locale.languageCode);

      group('the bell on Home', () {
        testWidgets('shows the unread count and opens the notifications', (tester) async {
          notifications.items.addAll([
            makeNotification(),
            makeNotification(id: 'n2', kind: NotificationKind.cancelledByClinic),
            makeNotification(id: 'n3', readAt: DateTime.utc(2026, 12, 9)),
          ]);
          await open(tester);

          expect(find.byKey(const Key('notifications-bell')), findsOneWidget);
          expect(
            find.descendant(
              of: find.byKey(const Key('notifications-badge')),
              matching: find.text('2'),
            ),
            findsOneWidget,
          );
          expect(find.bySemanticsLabel(l10n.notificationsBellUnread(2)), findsOneWidget);

          await tester.tap(find.byKey(const Key('notifications-bell')));
          await tester.pumpAndSettle();

          expect(find.text(l10n.notificationsTitle), findsOneWidget);
          expect(find.byKey(const Key('notifications-list')), findsOneWidget);
        });

        testWidgets('has no badge when everything is read', (tester) async {
          notifications.items.add(makeNotification(readAt: DateTime.utc(2026, 12, 9)));
          await open(tester);

          expect(find.byKey(const Key('notifications-bell')), findsOneWidget);
          expect(
            find.descendant(
              of: find.byKey(const Key('notifications-badge')),
              matching: find.byType(Text),
            ),
            findsNothing,
          );
          expect(find.bySemanticsLabel(l10n.notificationsBell), findsOneWidget);
        });
      });

      group('the screen', () {
        testWidgets('lists them newest first with the right language, unread dots and actions', (
          tester,
        ) async {
          final reschedule = makeNotification();
          final cancelled = makeNotification(id: 'n2', kind: NotificationKind.cancelledByClinic);
          final read = makeNotification(
            id: 'n3',
            kind: NotificationKind.cancelledByClinic,
            readAt: DateTime.utc(2026, 12, 9),
          );
          notifications.items.addAll([reschedule, cancelled, read]);
          await open(tester, AppRoutes.patientNotifications);

          expect(find.text(title(reschedule)), findsOneWidget);
          expect(find.text(title(cancelled)), findsNWidgets(2)); // n2 and the read n3
          expect(find.text(reschedule.body(locale.languageCode)), findsOneWidget);
          expect(find.byKey(const Key('unread-n1')), findsOneWidget);
          expect(find.byKey(const Key('unread-n2')), findsOneWidget);
          expect(find.byKey(const Key('unread-n3')), findsNothing);
          expect(find.text(l10n.bookingReschedule), findsOneWidget);
          expect(find.text(l10n.notificationsViewBookings), findsNWidgets(2));
          expect(
            Directionality.of(tester.element(find.byKey(const Key('notification-n1')))),
            isAr ? TextDirection.rtl : TextDirection.ltr,
          );
        });

        testWidgets('shows an empty state', (tester) async {
          await open(tester, AppRoutes.patientNotifications);

          expect(find.byKey(const Key('notifications-empty')), findsOneWidget);
          expect(find.text(l10n.notificationsEmptyTitle), findsOneWidget);
          expect(find.byKey(const Key('notifications-mark-all')), findsNothing);
        });

        testWidgets('shows the failure with a retry that reloads', (tester) async {
          notifications.listFailure = const AppFailure(code: AppErrorCode.network);
          await open(tester, AppRoutes.patientNotifications);
          expect(find.text(l10n.retry), findsOneWidget);

          notifications
            ..listFailure = null
            ..items.add(makeNotification());
          await tester.tap(find.text(l10n.retry));
          await tester.pumpAndSettle();

          expect(find.byKey(const Key('notification-n1')), findsOneWidget);
        });

        testWidgets('Mark all as read clears the dots and the badge', (tester) async {
          notifications.items.addAll([makeNotification(), makeNotification(id: 'n2')]);
          await open(tester, AppRoutes.patientNotifications);

          await tester.tap(find.byKey(const Key('notifications-mark-all')));
          await tester.pumpAndSettle();

          expect(notifications.markAllCalls, 1);
          expect(find.byKey(const Key('unread-n1')), findsNothing);
          expect(find.byKey(const Key('unread-n2')), findsNothing);
          expect(find.byKey(const Key('notifications-mark-all')), findsNothing);
        });

        testWidgets('Mark all failing says so and keeps the dots', (tester) async {
          notifications.items.add(makeNotification());
          await open(tester, AppRoutes.patientNotifications);
          notifications.markFailure = const AppFailure(code: AppErrorCode.network);

          await tester.tap(find.byKey(const Key('notifications-mark-all')));
          await tester.pumpAndSettle();

          expect(snack(l10n.notificationsMarkFailed), findsOneWidget);
          expect(find.byKey(const Key('unread-n1')), findsOneWidget);
        });

        testWidgets('Show more loads the next page', (tester) async {
          notifications = FakeNotificationsRepository(
            items: [for (var i = 0; i < 3; i++) makeNotification(id: 'n$i')],
            pageSize: 2,
          );
          await open(tester, AppRoutes.patientNotifications);
          expect(find.byKey(const Key('notification-n2')), findsNothing);

          await tester.tap(find.byKey(const Key('notifications-load-more')));
          await tester.pumpAndSettle();

          expect(find.byKey(const Key('notification-n2')), findsOneWidget);
          expect(find.byKey(const Key('notifications-load-more')), findsNothing);
        });
      });

      group('acting on one', () {
        testWidgets(
          'tap marks it read and opens My bookings, where the flagged visit is rescheduled',
          (tester) async {
            bookings.bookings.add(
              makeBooking(startsAt: '2026-12-13T16:00:00+02:00', needsReschedule: true),
            );
            notifications.items.add(makeNotification(startsAt: '2026-12-13T16:00:00+02:00'));
            await open(tester);
            expect(find.byKey(const Key('notifications-badge')), findsOneWidget);

            await tester.tap(find.byKey(const Key('notifications-bell')));
            await tester.pumpAndSettle();
            await tester.tap(find.byKey(const Key('notification-n1')));
            await tester.pumpAndSettle();

            expect(notifications.markedRead, ['n1']);
            expect(find.byKey(const Key('bookings-list')), findsOneWidget);
            expect(find.byKey(const Key('needs-reschedule')), findsOneWidget);

            await tester.tap(find.byKey(const Key('reschedule-b1')));
            await tester.pumpAndSettle();
            expect(find.text(l10n.rescheduleTitle), findsOneWidget);

            // The badge is gone once the patient is back on Home.
            container.read(routerProvider).go(AppRoutes.patientHome);
            await tester.pumpAndSettle();
            expect(
              find.descendant(
                of: find.byKey(const Key('notifications-badge')),
                matching: find.byType(Text),
              ),
              findsNothing,
            );
          },
        );

        testWidgets('a failure to mark read still opens the bookings and says so', (tester) async {
          notifications.items.add(makeNotification(kind: NotificationKind.cancelledByClinic));
          await open(tester, AppRoutes.patientNotifications);
          notifications.markFailure = const AppFailure(code: AppErrorCode.network);

          await tester.tap(find.byKey(const Key('notification-n1')));
          await tester.pumpAndSettle();

          expect(find.byKey(const Key('bookings-list')), findsOneWidget);
          expect(snack(l10n.notificationsMarkFailed), findsOneWidget);
        });
      });
    });
  }

  group('doctors do not get the bell', () {
    testWidgets('the doctor area has no notifications route in the patient tabs', (tester) async {
      await tester.pumpMawidApp(signInAs: UserRole.doctor);

      expect(find.byKey(const Key('notifications-bell')), findsNothing);
    });
  });
}

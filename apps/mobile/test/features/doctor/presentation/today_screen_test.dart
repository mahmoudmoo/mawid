import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/data/dio_doctor_bookings_repository.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';

import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

/// The day the tests run on: Thursday 10 December 2026, 19:00 in Cairo.
List<DoctorBooking> _day() => [
  makeVisit(
    id: 'seen',
    patient: 'Youssef Ali',
    startsAt: '2026-12-10T16:00:00+02:00',
    endsAt: '2026-12-10T16:30:00+02:00',
    status: BookingStatus.attended,
  ),
  makeVisit(
    id: 'now',
    startsAt: '2026-12-10T18:45:00+02:00',
    endsAt: '2026-12-10T19:15:00+02:00',
    source: BookingSource.agent,
  ),
  makeVisit(
    id: 'later',
    patient: 'Hassan Mahmoud',
    startsAt: '2026-12-10T19:30:00+02:00',
    endsAt: '2026-12-10T20:00:00+02:00',
  ),
];

void main() {
  for (final locale in const [Locale('en'), Locale('ar')]) {
    final isAr = locale.languageCode == 'ar';
    final l10n = isAr ? AppLocalizationsAr() : AppLocalizationsEn();

    group('[${locale.languageCode}] Doctor Today screen', () {
      late FakeDoctorBookingsRepository repository;
      late DateTime now;

      /// A tall phone, so the lazily built list has every card on screen.
      void tallPhone(WidgetTester tester) {
        tester.view
          ..physicalSize = const Size(412, 1400)
          ..devicePixelRatio = 1;
        addTearDown(tester.view.reset);
      }

      Future<void> pump(
        WidgetTester tester, {
        List<DoctorBooking>? visits,
        String? doctorId,
      }) async {
        tallPhone(tester);
        repository = FakeDoctorBookingsRepository(today: visits ?? _day());
        now = testNow;
        await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.doctor,
          doctorId: doctorId,
          fullName: 'Ahmed Samir',
          overrides: [
            doctorBookingsRepositoryProvider.overrideWithValue(repository),
            clockProvider.overrideWithValue(() => now),
          ],
        );
      }

      String stat(WidgetTester tester, String key) {
        final tile = find.byKey(Key(key));
        return (tester.widget(
                  find.descendant(of: tile, matching: find.byKey(const Key('stat-value'))),
                )
                as Text)
            .data!;
      }

      bool enabled(WidgetTester tester, String key) {
        final button = tester.widget(find.byKey(Key(key))) as ButtonStyleButton;
        return button.onPressed != null;
      }

      testWidgets('shows the header, the stat tiles and the next patient', (tester) async {
        await pump(tester);

        expect(
          Directionality.of(tester.element(find.byKey(const Key('today-header')))),
          isAr ? TextDirection.rtl : TextDirection.ltr,
        );
        expect(
          find.text('${isAr ? 'الخميس 10 ديسمبر' : 'Thursday 10 December'} · ${l10n.todayToday}'),
          findsOneWidget,
        );
        expect(find.byKey(const Key('today-doctor')), findsOneWidget);
        expect(stat(tester, 'stat-total'), '3');
        expect(stat(tester, 'stat-seen'), '1');
        expect(stat(tester, 'stat-left'), '2');
        final next = find.byKey(const Key('next-patient'));
        expect(
          find.descendant(of: next, matching: find.text(l10n.todayNextPatient)),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: next,
            matching: find.text('${isAr ? '6:45 م' : '6:45 PM'} · Nour Hany'),
          ),
          findsOneWidget,
        );
        expect(find.byKey(const Key('avatar-menu')), findsOneWidget);
      });

      testWidgets('lists visits in order with status pills and the assistant badge', (
        tester,
      ) async {
        await pump(tester);

        final patients = tester
            .widgetList<Text>(find.byKey(const Key('visit-patient')))
            .map((t) => t.data);
        expect(patients, ['Youssef Ali', 'Nour Hany', 'Hassan Mahmoud']);
        final pills = tester
            .widgetList<Text>(find.byKey(const Key('visit-status')))
            .map((t) => t.data);
        expect(pills, [l10n.statusAttended, l10n.statusConfirmed, l10n.statusConfirmed]);
        expect(find.byKey(const Key('via-assistant')), findsOneWidget);
        expect(find.text(l10n.todayVisit), findsNWidgets(3));
      });

      testWidgets('actions are offered by status and enabled only once the visit started', (
        tester,
      ) async {
        await pump(tester);

        // Started and confirmed: both actions on.
        expect(enabled(tester, 'attended-now'), isTrue);
        expect(enabled(tester, 'no-show-now'), isTrue);
        // Starts at 19:30, it is 19:00: shown but off.
        expect(enabled(tester, 'attended-later'), isFalse);
        expect(enabled(tester, 'no-show-later'), isFalse);
        // Already marked: only Undo.
        expect(find.byKey(const Key('undo-seen')), findsOneWidget);
        expect(find.byKey(const Key('attended-seen')), findsNothing);
      });

      testWidgets('marking attended updates the tiles, the pill and who is next', (tester) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('attended-now')));
        await tester.pumpAndSettle();

        expect(repository.marks.single, (id: 'now', status: BookingStatus.attended));
        expect(stat(tester, 'stat-seen'), '2');
        expect(stat(tester, 'stat-left'), '1');
        expect(find.byKey(const Key('undo-now')), findsOneWidget);
        // Nour is done: the card moves on to the next confirmed visit.
        expect(
          find.descendant(
            of: find.byKey(const Key('next-patient')),
            matching: find.text('${isAr ? '7:30 م' : '7:30 PM'} · Hassan Mahmoud'),
          ),
          findsOneWidget,
        );
      });

      testWidgets('no-show is not counted as seen or left', (tester) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('no-show-now')));
        await tester.pumpAndSettle();

        expect(stat(tester, 'stat-total'), '3');
        expect(stat(tester, 'stat-seen'), '1');
        expect(stat(tester, 'stat-left'), '1');
        final pills = tester
            .widgetList<Text>(find.byKey(const Key('visit-status')))
            .map((t) => t.data);
        expect(pills, contains(l10n.statusNoShow));
      });

      testWidgets('undo puts a marked visit back', (tester) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('undo-seen')));
        await tester.pumpAndSettle();

        expect(repository.marks.single, (id: 'seen', status: BookingStatus.confirmed));
        expect(stat(tester, 'stat-seen'), '0');
        expect(stat(tester, 'stat-left'), '3');
        expect(find.byKey(const Key('attended-seen')), findsOneWidget);
      });

      testWidgets('a refused mark rolls back and shows the error in a snackbar', (tester) async {
        await pump(tester);
        repository.nextMarkFailure = const AppFailure(code: AppErrorCode.network);

        await tester.tap(find.byKey(const Key('attended-now')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.errorNetwork), findsOneWidget);
        expect(stat(tester, 'stat-seen'), '1');
        expect(find.byKey(const Key('attended-now')), findsOneWidget);
      });

      testWidgets('the server saying "not started" is explained and the list reloads', (
        tester,
      ) async {
        await pump(tester);
        repository.nextMarkFailure = const AppFailure(code: AppErrorCode.bookingNotStarted);

        await tester.tap(find.byKey(const Key('attended-now')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.todayNotStarted), findsOneWidget);
        expect(repository.dayCalls, hasLength(2));
      });

      testWidgets('a double tap sends one request', (tester) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('attended-now')));
        await tester.tap(find.byKey(const Key('attended-now')), warnIfMissed: false);
        await tester.pumpAndSettle();

        expect(repository.marks, hasLength(1));
      });

      testWidgets('reloads every 60 seconds and enables a visit when its time comes', (
        tester,
      ) async {
        await pump(tester);
        expect(enabled(tester, 'attended-later'), isFalse);
        expect(repository.dayCalls, hasLength(1));

        now = now.add(const Duration(minutes: 31)); // 19:31 Cairo
        await tester.pump(const Duration(seconds: 60));
        await tester.pumpAndSettle();

        expect(repository.dayCalls, hasLength(2));
        expect(enabled(tester, 'attended-later'), isTrue);
      });

      testWidgets('does not reload while another tab is showing', (tester) async {
        await pump(tester);

        await tester.tap(find.text(l10n.tabTimeOff));
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 61));

        expect(repository.dayCalls, hasLength(1));
      });

      testWidgets('pull to refresh reloads the day', (tester) async {
        await pump(tester);

        await tester.fling(find.byKey(const Key('today-list')), const Offset(0, 400), 1000);
        await tester.pumpAndSettle();

        expect(repository.dayCalls, hasLength(2));
      });

      testWidgets('tomorrow shows its own list, without a next-patient card', (tester) async {
        await pump(tester);
        repository.byDay['2026-12-11'] = [
          makeVisit(
            id: 'tm',
            patient: 'Mariam Tarek',
            startsAt: '2026-12-11T16:00:00+02:00',
            endsAt: '2026-12-11T16:30:00+02:00',
          ),
        ];

        await tester.tap(find.byKey(const Key('day-1')));
        await tester.pumpAndSettle();

        expect(repository.dayCalls.last, '2026-12-11');
        expect(find.text('Mariam Tarek'), findsOneWidget);
        expect(find.byKey(const Key('next-patient')), findsNothing);
        expect(
          find.text('${isAr ? 'الجمعة 11 ديسمبر' : 'Friday 11 December'} · ${l10n.todayTomorrow}'),
          findsOneWidget,
        );
        // The visit is in the future: it cannot be marked yet.
        expect(enabled(tester, 'attended-tm'), isFalse);
      });

      testWidgets('the header shows the doctor profile name in the app language', (tester) async {
        await pump(tester, doctorId: 'd2');

        final shown = tester.widget<Text>(find.byKey(const Key('today-doctor'))).data;
        expect(shown, isAr ? 'د. منى عادل' : 'Dr. Mona Adel');
        expect(shown, isNot(contains('Ahmed Samir')));
      });

      testWidgets('the header falls back to the account name without a doctor profile', (
        tester,
      ) async {
        await pump(tester);

        expect(
          tester.widget<Text>(find.byKey(const Key('today-doctor'))).data,
          l10n.todayDoctorName('Ahmed Samir'),
        );
      });

      testWidgets('the first stat is labelled for the selected day', (tester) async {
        await pump(tester);
        String label() =>
            (tester.widget(
                      find
                          .descendant(
                            of: find.byKey(const Key('stat-total')),
                            matching: find.byType(Text),
                          )
                          .last,
                    )
                    as Text)
                .data!;
        expect(label(), l10n.todayStatToday);

        await tester.tap(find.byKey(const Key('day-1')));
        await tester.pumpAndSettle();
        expect(label(), l10n.todayTomorrow);

        await tester.tap(find.byKey(const Key('day-${-1}')));
        await tester.pumpAndSettle();
        expect(label(), l10n.todayYesterday);
      });

      testWidgets('an empty day says so', (tester) async {
        await pump(tester, visits: const []);

        expect(find.byKey(const Key('today-empty')), findsOneWidget);
        expect(find.text(l10n.todayEmpty), findsOneWidget);
        expect(stat(tester, 'stat-total'), '0');
      });

      testWidgets('a failed load offers a retry', (tester) async {
        repository =
            FakeDoctorBookingsRepository()
              ..listFailure = const AppFailure(code: AppErrorCode.network);
        now = testNow;
        await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.doctor,
          overrides: [
            doctorBookingsRepositoryProvider.overrideWithValue(repository),
            clockProvider.overrideWithValue(() => now),
          ],
        );
        expect(find.text(l10n.errorNetwork), findsOneWidget);

        repository
          ..listFailure = null
          ..byDay[null] = _day();
        await tester.tap(find.text(l10n.retry));
        await tester.pumpAndSettle();

        expect(stat(tester, 'stat-total'), '3');
      });

      testWidgets('the avatar menu switches the language', (tester) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('avatar-menu')));
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('menu-language')), findsOneWidget);
        expect(find.byKey(const Key('sign-out')), findsOneWidget);
      });
    });
  }
}

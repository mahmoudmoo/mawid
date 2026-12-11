import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mawid/features/booking/domain/availability.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/features/doctors/data/dio_doctors_repository.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';

import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

const _thu = '2026-12-10';
const _fri = '2026-12-11';
const _sat = '2026-12-12';

void main() {
  for (final locale in const [Locale('en'), Locale('ar')]) {
    final isAr = locale.languageCode == 'ar';
    final l10n = isAr ? AppLocalizationsAr() : AppLocalizationsEn();

    group('[${locale.languageCode}] doctor profile', () {
      late FakeDoctorsRepository doctors;
      late FakeAvailabilityRepository availability;

      setUp(() {
        doctors = FakeDoctorsRepository();
        availability = FakeAvailabilityRepository();
      });

      Future<ProviderContainer> open(WidgetTester tester) async {
        final container = await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.patient,
          overrides: [
            doctorsRepositoryProvider.overrideWithValue(doctors),
            availabilityRepositoryProvider.overrideWithValue(availability),
          ],
        );
        container.read(routerProvider).go(AppRoutes.patientDoctor('d1'));
        await tester.pumpAndSettle();
        return container;
      }

      Finder slot(String date, String hhmm) => find.byKey(Key('slot-${date}T$hhmm:00+02:00'));

      Finder bookButton() => find.byKey(const Key('book-button'));

      VoidCallback? onPressed(WidgetTester tester) =>
          tester.widget<FilledButton>(bookButton()).onPressed;

      testWidgets('shows the header, the three tiles and a mirrored back arrow', (tester) async {
        await open(tester);

        expect(
          Directionality.of(tester.element(find.byKey(const Key('doctor-name')))),
          isAr ? TextDirection.rtl : TextDirection.ltr,
        );
        expect(find.text(l10n.doctorScreenTitle), findsOneWidget);
        expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsOneWidget);
        expect(find.text(isAr ? 'أسنان' : 'Dentistry'), findsOneWidget);
        expect(find.text(l10n.doctorRatingLine('4.9', 128)), findsOneWidget);
        expect(find.text(l10n.feeEgp(300)), findsOneWidget);
        expect(find.text(l10n.visitMinutes(30)), findsOneWidget);
        expect(find.text('128'), findsOneWidget);
        final arrow = tester.widget<Icon>(
          find.descendant(of: find.byType(BackButton), matching: find.byType(Icon)),
        );
        expect(arrow.icon!.matchTextDirection, isTrue);
      });

      testWidgets('lists 14 days in reading order and disables the closed one', (tester) async {
        await open(tester);

        final first = tester.getCenter(find.byKey(const Key('day-$_thu'))).dx;
        final second = tester.getCenter(find.byKey(const Key('day-$_sat'))).dx;
        expect(isAr ? first > second : first < second, isTrue);

        expect(find.text(l10n.dayClosed), findsOneWidget);
        expect(tester.widget<InkWell>(find.byKey(const Key('day-$_fri'))).onTap, isNull);

        await tester.tap(find.byKey(const Key('day-$_fri')), warnIfMissed: false);
        await tester.pumpAndSettle();
        // Still on Thursday: its slots are shown.
        expect(slot(_thu, '16:00'), findsOneWidget);
      });

      testWidgets('opens on the first day that has a free time', (tester) async {
        availability.availability = defaultAvailability(bookedDays: 1);
        await open(tester);

        // Thu is fully booked and Fri is closed, so the grid shows Saturday.
        expect(slot(_sat, '16:00'), findsOneWidget);
        expect(slot(_thu, '16:00'), findsNothing);
      });

      testWidgets('shows free, taken and helper text; a taken slot cannot be picked', (
        tester,
      ) async {
        await open(tester);

        expect(find.text(l10n.clock(16 * 60)), findsOneWidget);
        expect(find.text(l10n.timesHelper), findsOneWidget);
        expect(onPressed(tester), isNull);
        expect(find.text(l10n.bookPickTime), findsOneWidget);

        final taken = slot(_thu, '16:30');
        expect(tester.widget<InkWell>(taken).onTap, isNull);
        final text = tester.widget<Text>(find.descendant(of: taken, matching: find.byType(Text)));
        expect(text.style?.decoration, TextDecoration.lineThrough);

        await tester.tap(taken, warnIfMissed: false);
        await tester.pumpAndSettle();

        expect(onPressed(tester), isNull);
      });

      testWidgets('picking a time enables the button with the right label', (tester) async {
        await open(tester);

        await tester.tap(slot(_thu, '17:00'));
        await tester.pumpAndSettle();

        final when = l10n.whenLabel(makeSlot(_thu, '17:00').time);
        expect(find.text(l10n.bookFor(when)), findsOneWidget);
        expect(onPressed(tester), isNotNull);
        expect(
          find.bySemanticsLabel(RegExp('^${RegExp.escape(l10n.clock(17 * 60))}\$')),
          findsOneWidget,
        );
      });

      testWidgets('picking another day clears the time and shows that day', (tester) async {
        await open(tester);
        await tester.tap(slot(_thu, '17:00'));
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(const Key('day-$_sat')));
        await tester.pumpAndSettle();

        expect(onPressed(tester), isNull);
        expect(slot(_sat, '16:00'), findsOneWidget);
        expect(slot(_thu, '17:00'), findsNothing);

        await tester.tap(slot(_sat, '17:30'));
        await tester.pumpAndSettle();

        expect(
          find.text(l10n.bookFor(l10n.whenLabel(makeSlot(_sat, '17:30').time))),
          findsOneWidget,
        );
      });

      testWidgets('Book goes to the confirm route carrying the picked slot', (tester) async {
        await open(tester);
        await tester.tap(slot(_thu, '17:00'));
        await tester.pumpAndSettle();

        await tester.tap(bookButton());
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('confirm-placeholder')), findsOneWidget);
        expect(find.text(l10n.confirmTitle), findsOneWidget);
        expect(
          find.text(
            l10n.confirmPlaceholder(
              l10n.whenLabel(makeSlot(_thu, '17:00').time),
              defaultDoctors().first.name(locale.languageCode),
            ),
          ),
          findsOneWidget,
        );
      });

      testWidgets('an open day with no slots left explains it', (tester) async {
        availability.availability = const DoctorAvailability(
          days: [AvailabilityDay(date: _thu, closed: false, slots: [])],
        );
        await open(tester);

        await tester.tap(find.byKey(const Key('day-$_thu')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.timesEmptyDay), findsOneWidget);
        expect(onPressed(tester), isNull);
      });

      testWidgets('an availability error shows retry and recovers', (tester) async {
        availability.failure = const AppFailure(code: AppErrorCode.network);
        await open(tester);

        expect(find.text(l10n.errorNetwork), findsOneWidget);
        expect(onPressed(tester), isNull);

        availability.failure = null;
        await tester.tap(find.text(l10n.retry));
        await tester.pumpAndSettle();

        expect(slot(_thu, '16:00'), findsOneWidget);
      });

      testWidgets('an unknown doctor shows the error state', (tester) async {
        doctors.doctorsFailure = const AppFailure(code: AppErrorCode.notFound);
        await open(tester);

        expect(find.byKey(const Key('doctor-name')), findsNothing);
        expect(find.text(l10n.retry), findsOneWidget);
      });
    });
  }

  testWidgets('a confirm link without a valid slot shows the generic error', (tester) async {
    final container = await tester.pumpMawidApp(signInAs: UserRole.patient);
    container.read(routerProvider).go('/patient/home/doctor/d1/confirm?startsAt=nonsense');
    await tester.pumpAndSettle();

    expect(find.text(AppLocalizationsEn().errorGeneric), findsOneWidget);
  });
}

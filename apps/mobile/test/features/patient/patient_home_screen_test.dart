import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/clock.dart';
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

void main() {
  for (final locale in const [Locale('en'), Locale('ar')]) {
    final isAr = locale.languageCode == 'ar';
    final l10n = isAr ? AppLocalizationsAr() : AppLocalizationsEn();

    group('[${locale.languageCode}] patient Home', () {
      late FakeDoctorsRepository doctors;
      late FakeAvailabilityRepository availability;

      setUp(() {
        doctors = FakeDoctorsRepository();
        availability = FakeAvailabilityRepository();
      });

      Future<ProviderContainer> pump(WidgetTester tester) => tester.pumpMawidApp(
        deviceLocale: locale,
        signInAs: UserRole.patient,
        overrides: [
          doctorsRepositoryProvider.overrideWithValue(doctors),
          availabilityRepositoryProvider.overrideWithValue(availability),
        ],
      );

      testWidgets('shows the greeting, banner, chips and doctor cards in the right direction', (
        tester,
      ) async {
        await pump(tester);

        expect(
          Directionality.of(tester.element(find.text(l10n.homeTitle))),
          isAr ? TextDirection.rtl : TextDirection.ltr,
        );
        expect(find.text(l10n.homeGreetingEvening('Youssef')), findsOneWidget);
        expect(find.text(l10n.homeTitle), findsOneWidget);
        expect(find.text(l10n.chatBannerTitle), findsOneWidget);
        expect(find.text(l10n.specialtyAll), findsOneWidget);
        expect(find.text(isAr ? 'أسنان' : 'Dentistry'), findsWidgets);
        expect(find.text(isAr ? 'جلدية' : 'Dermatology'), findsWidgets);

        // First chip sits at the reading start: left in English, right in Arabic.
        final all = tester.getCenter(find.byKey(const Key('specialty-all'))).dx;
        final dentistryChip = tester.getCenter(find.byKey(const Key('specialty-dentistry'))).dx;
        expect(isAr ? all > dentistryChip : all < dentistryChip, isTrue);

        for (final doctor in defaultDoctors()) {
          expect(find.text(doctor.name(locale.languageCode)), findsOneWidget);
        }
        expect(
          find.text(l10n.doctorSubtitle(isAr ? 'أسنان' : 'Dentistry', l10n.feeEgp(300))),
          findsOneWidget,
        );
        expect(find.text('4.9'), findsNWidgets(2));
        // "Thu 10 Dec · 4:00 PM" is the first free slot of the fixture.
        final next = l10n.nextFree(l10n.whenLabel(defaultAvailability().nextFree!.slot.time));
        expect(find.text(next), findsNWidgets(3));
        expect(find.text('AS'), isAr ? findsNothing : findsOneWidget);
      });

      testWidgets('shows skeletons while loading, then the doctors', (tester) async {
        final gate = Completer<void>();
        doctors.gate = gate.future;
        await pump(tester);

        expect(find.byKey(const Key('doctors-loading')), findsOneWidget);
        expect(find.text('Dr. Ahmed Samir'), findsNothing);

        gate.complete();
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('doctors-loading')), findsNothing);
        expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsOneWidget);
      });

      testWidgets('shows the empty state when no doctor matches', (tester) async {
        doctors = FakeDoctorsRepository(doctors: []);
        await pump(tester);

        expect(find.text(l10n.doctorsEmpty), findsOneWidget);
      });

      testWidgets('shows the error with a retry that reloads', (tester) async {
        doctors.doctorsFailure = const AppFailure(code: AppErrorCode.network);
        await pump(tester);

        expect(find.text(l10n.errorNetwork), findsOneWidget);

        doctors.doctorsFailure = null;
        await tester.tap(find.text(l10n.retry));
        await tester.pumpAndSettle();

        expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsOneWidget);
      });

      testWidgets('a failed catalogue still leaves "All" and the doctors', (tester) async {
        doctors.specialtiesFailure = const AppFailure(code: AppErrorCode.network);
        await pump(tester);

        expect(find.byKey(const Key('specialty-all')), findsOneWidget);
        expect(find.byKey(const Key('specialty-dentistry')), findsNothing);
        expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsOneWidget);
      });

      testWidgets('tapping a specialty chip filters the doctors, All brings them back', (
        tester,
      ) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('specialty-dermatology')));
        await tester.pumpAndSettle();

        expect(doctors.doctorsCalls, contains('dermatology'));
        expect(find.text(defaultDoctors()[2].name(locale.languageCode)), findsOneWidget);
        expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsNothing);
        expect(
          tester.widget<ChoiceChip>(find.byKey(const Key('specialty-dermatology'))).selected,
          isTrue,
        );

        await tester.tap(find.byKey(const Key('specialty-all')));
        await tester.pumpAndSettle();

        expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsOneWidget);
      });

      testWidgets('a doctor with nothing free soon says so', (tester) async {
        availability.byDoctor['d1'] = const DoctorAvailability(
          days: [AvailabilityDay(date: '2026-12-10', closed: false, slots: [])],
        );
        await pump(tester);

        expect(find.text(l10n.nextFreeNone), findsOneWidget);
      });

      testWidgets('a failed availability call keeps the card without the next-free line', (
        tester,
      ) async {
        availability.failure = const AppFailure(code: AppErrorCode.network);
        await pump(tester);

        expect(find.text(defaultDoctors().first.name(locale.languageCode)), findsOneWidget);
        expect(find.byKey(const Key('next-free-d1')), findsNothing);
      });

      testWidgets('pull to refresh reloads doctors and availability', (tester) async {
        await pump(tester);
        final doctorCalls = doctors.doctorsCalls.length;
        final availabilityCalls = availability.calls.length;

        await tester.fling(find.byType(ListView).first, const Offset(0, 400), 1000);
        await tester.pumpAndSettle();

        expect(doctors.doctorsCalls.length, greaterThan(doctorCalls));
        expect(availability.calls.length, greaterThan(availabilityCalls));
      });

      testWidgets('tapping a card opens that doctor', (tester) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('doctor-d1')));
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('doctor-name')), findsOneWidget);
        expect(find.text(l10n.doctorScreenTitle), findsOneWidget);
      });

      testWidgets('the banner opens the Assistant tab', (tester) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('chat-banner')));
        await tester.pumpAndSettle();

        expect(find.widgetWithText(AppBar, l10n.tabAssistant), findsOneWidget);
      });

      testWidgets('the avatar menu switches the language', (tester) async {
        await pump(tester);

        await tester.tap(find.byKey(const Key('avatar-menu')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('menu-language')));
        await tester.pumpAndSettle();

        final other = isAr ? AppLocalizationsEn() : AppLocalizationsAr();
        expect(find.text(other.homeTitle), findsOneWidget);
      });
    });
  }

  testWidgets('the greeting follows the hour of the day', (tester) async {
    final l10n = AppLocalizationsEn();
    for (final (hour, greeting) in [
      (8, l10n.homeGreetingMorning('Youssef')),
      (14, l10n.homeGreetingAfternoon('Youssef')),
    ]) {
      await tester.pumpMawidApp(
        signInAs: UserRole.patient,
        overrides: [nowProvider.overrideWithValue(DateTime(2026, 12, 10, hour))],
      );
      expect(find.text(greeting), findsOneWidget, reason: 'hour $hour');
    }
  });
}

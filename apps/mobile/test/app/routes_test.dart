import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/features/auth/domain/session.dart';

import '../helpers/fakes.dart';

void main() {
  final patient = AsyncData(makeSession());
  final doctor = AsyncData(makeSession(role: UserRole.doctor));
  final admin = AsyncData(makeSession(role: UserRole.clinicAdmin));
  const signedOut = AsyncData<Session?>(null);
  const restoring = AsyncLoading<Session?>();

  String? go(AsyncValue<Session?> auth, String location) =>
      redirectFor(auth: auth, location: location);

  test('doctor and confirm paths stay inside the patient area and encode their parts', () {
    expect(AppRoutes.patientDoctor('d1'), '/patient/home/doctor/d1');
    expect(AppRoutes.patientDoctor('a/b'), '/patient/home/doctor/a%2Fb');
    expect(
      AppRoutes.patientConfirm('d1', '2026-12-10T16:00:00+02:00'),
      '/patient/home/doctor/d1/confirm?startsAt=2026-12-10T16%3A00%3A00%2B02%3A00',
    );
    expect(go(patient, AppRoutes.patientDoctor('d1')), isNull);
    expect(go(doctor, AppRoutes.patientDoctor('d1')), AppRoutes.doctorToday);
  });

  test('the reschedule path carries the booking start so the picker opens on its day', () {
    expect(
      AppRoutes.patientReschedule('b1', 'd1', '2026-12-14T18:00:00+02:00'),
      '/patient/bookings/reschedule/b1/d1?startsAt=2026-12-14T18%3A00%3A00%2B02%3A00',
    );
  });

  group('redirectFor', () {
    test('restoring the session: only the splash shows', () {
      expect(go(restoring, AppRoutes.login), AppRoutes.splash);
      expect(go(restoring, AppRoutes.patientHome), AppRoutes.splash);
      expect(go(restoring, AppRoutes.splash), isNull);
    });

    test('signed out: everything goes to /login, /login stays', () {
      expect(go(signedOut, AppRoutes.patientHome), AppRoutes.login);
      expect(go(signedOut, AppRoutes.doctorToday), AppRoutes.login);
      expect(go(signedOut, AppRoutes.useWeb), AppRoutes.login);
      expect(go(signedOut, AppRoutes.splash), AppRoutes.login);
      expect(go(signedOut, '/'), AppRoutes.login);
      expect(go(signedOut, AppRoutes.login), isNull);
    });

    test('an auth error is treated as signed out', () {
      final failed = AsyncError<Session?>(Exception('boom'), StackTrace.empty);
      expect(go(failed, AppRoutes.patientHome), AppRoutes.login);
    });

    test('debug routes are reachable in any state', () {
      expect(go(signedOut, AppRoutes.debugHealth), isNull);
      expect(go(restoring, AppRoutes.debugHealth), isNull);
      expect(go(doctor, AppRoutes.debugHealth), isNull);
    });

    test('PATIENT: /login, splash and / go to /patient/home', () {
      expect(go(patient, AppRoutes.login), AppRoutes.patientHome);
      expect(go(patient, AppRoutes.splash), AppRoutes.patientHome);
      expect(go(patient, '/'), AppRoutes.patientHome);
      expect(go(patient, AppRoutes.patientBookings), isNull);
    });

    test('DOCTOR: /login goes to /doctor/today, own area stays', () {
      expect(go(doctor, AppRoutes.login), AppRoutes.doctorToday);
      expect(go(doctor, AppRoutes.doctorTimeOff), isNull);
    });

    test('CLINIC_ADMIN: everything goes to the use-the-web-dashboard screen', () {
      expect(go(admin, AppRoutes.login), AppRoutes.useWeb);
      expect(go(admin, AppRoutes.patientHome), AppRoutes.useWeb);
      expect(go(admin, AppRoutes.doctorToday), AppRoutes.useWeb);
      expect(go(admin, AppRoutes.useWeb), isNull);
    });

    test("a role never sees the other role's area", () {
      expect(go(patient, AppRoutes.doctorTimeOff), AppRoutes.patientHome);
      expect(go(doctor, AppRoutes.patientBookings), AppRoutes.doctorToday);
    });

    test('unknown locations go to the role home', () {
      expect(go(patient, '/nowhere'), AppRoutes.patientHome);
    });
  });

  test('homeFor maps every role', () {
    expect(AppRoutes.homeFor(UserRole.patient), AppRoutes.patientHome);
    expect(AppRoutes.homeFor(UserRole.doctor), AppRoutes.doctorToday);
    expect(AppRoutes.homeFor(UserRole.clinicAdmin), AppRoutes.useWeb);
  });
}

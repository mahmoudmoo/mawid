import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/features/auth/domain/session.dart';

void main() {
  const patient = Session(role: UserRole.patient);
  const doctor = Session(role: UserRole.doctor);

  group('redirectFor', () {
    test('signed out: everything goes to /login, /login stays', () {
      expect(redirectFor(session: null, location: AppRoutes.patientHome), AppRoutes.login);
      expect(redirectFor(session: null, location: AppRoutes.doctorToday), AppRoutes.login);
      expect(redirectFor(session: null, location: '/'), AppRoutes.login);
      expect(redirectFor(session: null, location: AppRoutes.login), isNull);
    });

    test('debug routes are reachable in any state', () {
      expect(redirectFor(session: null, location: AppRoutes.debugHealth), isNull);
      expect(redirectFor(session: doctor, location: AppRoutes.debugHealth), isNull);
    });

    test('signed in: /login and / go to the role home', () {
      expect(redirectFor(session: patient, location: AppRoutes.login), AppRoutes.patientHome);
      expect(redirectFor(session: patient, location: '/'), AppRoutes.patientHome);
      expect(redirectFor(session: doctor, location: AppRoutes.login), AppRoutes.doctorToday);
    });

    test("a role never sees the other role's area", () {
      expect(
        redirectFor(session: patient, location: AppRoutes.doctorTimeOff),
        AppRoutes.patientHome,
      );
      expect(
        redirectFor(session: doctor, location: AppRoutes.patientBookings),
        AppRoutes.doctorToday,
      );
    });

    test('unknown locations go to the role home', () {
      expect(redirectFor(session: patient, location: '/nowhere'), AppRoutes.patientHome);
    });

    test('own area stays', () {
      expect(redirectFor(session: patient, location: AppRoutes.patientAssistant), isNull);
      expect(redirectFor(session: doctor, location: AppRoutes.doctorTimeOff), isNull);
    });
  });

  test('homeFor maps every role', () {
    expect(AppRoutes.homeFor(UserRole.patient), AppRoutes.patientHome);
    expect(AppRoutes.homeFor(UserRole.doctor), AppRoutes.doctorToday);
  });
}

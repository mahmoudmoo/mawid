import 'package:mawid/features/auth/domain/session.dart';

/// Every route path in one place, so links and redirects cannot drift apart.
abstract final class AppRoutes {
  static const login = '/login';
  static const patientHome = '/patient/home';
  static const patientAssistant = '/patient/assistant';
  static const patientBookings = '/patient/bookings';
  static const doctorToday = '/doctor/today';
  static const doctorTimeOff = '/doctor/time-off';

  /// Debug-only routes (not registered in release builds).
  static const debugHealth = '/debug/health';

  /// The landing tab for [role].
  static String homeFor(UserRole role) => switch (role) {
    UserRole.patient => patientHome,
    UserRole.doctor => doctorToday,
  };
}

/// Route guard used by go_router's `redirect`; returns where to go instead, or `null` to stay.
///
/// Rules: signed-out users only see `/login`; signed-in users never see `/login` and never the
/// other role's area. This is UX only — the API enforces roles on every request (Standards
/// §10), so a tampered client gains nothing. Debug routes are reachable in any state.
String? redirectFor({required Session? session, required String location}) {
  if (location.startsWith('/debug/')) return null;

  if (session == null) {
    return location == AppRoutes.login ? null : AppRoutes.login;
  }

  final home = AppRoutes.homeFor(session.role);
  final otherArea = switch (session.role) {
    UserRole.patient => '/doctor',
    UserRole.doctor => '/patient',
  };
  final ownArea = home.substring(0, home.indexOf('/', 1));

  if (location == AppRoutes.login ||
      location == '/' ||
      location.startsWith(otherArea) ||
      !location.startsWith(ownArea)) {
    return home;
  }
  return null;
}

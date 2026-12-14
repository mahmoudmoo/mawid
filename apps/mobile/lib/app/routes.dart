import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/features/auth/domain/session.dart';

/// Every route path in one place, so links and redirects cannot drift apart.
abstract final class AppRoutes {
  /// Shown while the stored session is being restored at launch.
  static const splash = '/splash';
  static const login = '/login';
  static const patientHome = '/patient/home';
  static const patientAssistant = '/patient/assistant';
  static const patientBookings = '/patient/bookings';

  /// The patient's in-app notifications; lives in the Home tab (the bell is on Home).
  static const patientNotifications = '$patientHome/notifications';

  /// A doctor's profile and slot picker; lives inside the Home tab so the tab bar stays.
  static String patientDoctor(String id) => '$patientHome/doctor/${Uri.encodeComponent(id)}';

  /// Confirmation of a picked slot. The slot is in the URL, so the screen
  /// survives a reload and can be deep-linked.
  static String patientConfirm(String doctorId, String startsAt) =>
      '${patientDoctor(doctorId)}/confirm?startsAt=${Uri.encodeQueryComponent(startsAt)}';

  /// Success screen after booking; lives in the Home tab like the flow that led to it.
  static String patientBooked(String bookingId) =>
      '$patientHome/booked/${Uri.encodeComponent(bookingId)}';

  /// A doctor's slot picker in reschedule mode for [bookingId]; lives in the Bookings tab. The
  /// booking's current [startsAt] is in the URL so the picker opens on its day.
  static String patientReschedule(String bookingId, String doctorId, String startsAt) =>
      '$patientBookings/reschedule/${Uri.encodeComponent(bookingId)}/${Uri.encodeComponent(doctorId)}'
      '?startsAt=${Uri.encodeQueryComponent(startsAt)}';

  static const doctorToday = '/doctor/today';
  static const doctorTimeOff = '/doctor/time-off';

  /// Clinic admins have no app experience; this screen points them to the web dashboard.
  static const useWeb = '/use-web';

  /// Debug-only routes (not registered in release builds).
  static const debugHealth = '/debug/health';

  /// The landing screen for [role].
  static String homeFor(UserRole role) => switch (role) {
    UserRole.patient => patientHome,
    UserRole.doctor => doctorToday,
    UserRole.clinicAdmin => useWeb,
  };
}

/// Route guard used by go_router's `redirect`; returns where to go instead, or `null` to stay.
///
/// Rules: while the session is restoring only the splash shows; signed-out users only see
/// `/login`; signed-in users never see `/login` or the splash and never another role's area.
/// This is UX only — the API enforces roles on every request (Standards §10), so a tampered
/// client gains nothing. Debug routes are reachable in any state.
String? redirectFor({required AsyncValue<Session?> auth, required String location}) {
  if (location.startsWith('/debug/')) return null;

  if (auth.isLoading) return location == AppRoutes.splash ? null : AppRoutes.splash;

  final session = auth.valueOrNull;
  if (session == null) {
    return location == AppRoutes.login ? null : AppRoutes.login;
  }

  final home = AppRoutes.homeFor(session.role);
  final area = home.substring(0, home.indexOf('/', 1) == -1 ? home.length : home.indexOf('/', 1));
  return location.startsWith(area) ? null : home;
}

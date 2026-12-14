import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/app/tab_shell.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/auth/presentation/login_screen.dart';
import 'package:mawid/features/auth/presentation/splash_screen.dart';
import 'package:mawid/features/auth/presentation/use_web_screen.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/presentation/doctor_screens.dart';
import 'package:mawid/features/health/presentation/health_screen.dart';
import 'package:mawid/features/notifications/presentation/notifications_screen.dart';
import 'package:mawid/features/patient/presentation/booked_screen.dart';
import 'package:mawid/features/patient/presentation/confirm_screen.dart';
import 'package:mawid/features/patient/presentation/doctor_profile_screen.dart';
import 'package:mawid/features/patient/presentation/my_bookings_screen.dart';
import 'package:mawid/features/patient/presentation/patient_screens.dart';

/// Whether debug-only routes (API status) are registered. Off in release builds.
final includeDebugRoutesProvider = Provider<bool>((ref) => kDebugMode);

/// The app router. Built once; session changes re-run [redirectFor] through
/// `refreshListenable` instead of recreating the router (which would reset navigation state).
final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier<int>(0);
  ref
    ..listen(authNotifierProvider, (_, _) => refresh.value++)
    ..onDispose(refresh.dispose);

  final router = GoRouter(
    initialLocation: AppRoutes.splash,
    refreshListenable: refresh,
    redirect:
        (context, state) =>
            redirectFor(auth: ref.read(authNotifierProvider), location: state.matchedLocation),
    routes: [
      GoRoute(path: AppRoutes.splash, builder: (context, state) => const SplashScreen()),
      GoRoute(path: AppRoutes.login, builder: (context, state) => const LoginScreen()),
      GoRoute(path: AppRoutes.useWeb, builder: (context, state) => const UseWebScreen()),
      StatefulShellRoute.indexedStack(
        builder:
            (context, state, shell) => TabShell(
              navigationShell: shell,
              labels: [context.l10n.tabHome, context.l10n.tabAssistant, context.l10n.tabBookings],
            ),
        branches: [
          _branch(
            AppRoutes.patientHome,
            const PatientHomeScreen(),
            routes: [
              GoRoute(
                path: 'doctor/:id',
                builder:
                    (context, state) => DoctorProfileScreen(doctorId: state.pathParameters['id']!),
                routes: [
                  GoRoute(
                    path: 'confirm',
                    builder:
                        (context, state) => ConfirmScreen(
                          doctorId: state.pathParameters['id']!,
                          startsAt: state.uri.queryParameters['startsAt'],
                        ),
                  ),
                ],
              ),
              GoRoute(
                path: 'notifications',
                builder: (context, state) => const NotificationsScreen(),
              ),
              GoRoute(
                path: 'booked/:bookingId',
                builder:
                    (context, state) => BookedScreen(
                      bookingId: state.pathParameters['bookingId']!,
                      booking: state.extra is Booking ? state.extra! as Booking : null,
                    ),
              ),
            ],
          ),
          _branch(AppRoutes.patientAssistant, const AssistantScreen()),
          _branch(
            AppRoutes.patientBookings,
            const MyBookingsScreen(),
            routes: [
              GoRoute(
                path: 'reschedule/:bookingId/:doctorId',
                builder:
                    (context, state) => DoctorProfileScreen(
                      doctorId: state.pathParameters['doctorId']!,
                      rescheduleBookingId: state.pathParameters['bookingId'],
                      currentStartsAt: state.uri.queryParameters['startsAt'],
                    ),
              ),
            ],
          ),
        ],
      ),
      StatefulShellRoute.indexedStack(
        builder:
            (context, state, shell) => TabShell(
              navigationShell: shell,
              labels: [context.l10n.tabToday, context.l10n.tabTimeOff],
            ),
        branches: [
          _branch(AppRoutes.doctorToday, const DoctorTodayScreen()),
          _branch(AppRoutes.doctorTimeOff, const DoctorTimeOffScreen()),
        ],
      ),
      if (ref.watch(includeDebugRoutesProvider))
        GoRoute(path: AppRoutes.debugHealth, builder: (context, state) => const HealthScreen()),
    ],
  );
  ref.onDispose(router.dispose);
  return router;
});

StatefulShellBranch _branch(String path, Widget screen, {List<RouteBase> routes = const []}) =>
    StatefulShellBranch(
      routes: [GoRoute(path: path, builder: (context, state) => screen, routes: routes)],
    );

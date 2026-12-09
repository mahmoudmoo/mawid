import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/features/auth/domain/session.dart';

/// Holds the current [Session] (`null` = signed out); the router redirects on every change.
///
/// Until real sign-in lands (MAW-8) this only supports an in-memory *preview* session picked on
/// the login screen. It grants nothing server-side: the API authorizes every request from the
/// token, never from this client-side role.
class SessionController extends Notifier<Session?> {
  @override
  Session? build() => null;

  /// Starts a local preview session for [role] (placeholder for MAW-8 sign-in).
  void startPreview(UserRole role) => state = Session(role: role);

  /// Clears the session; the router sends the user back to `/login`.
  void signOut() => state = null;
}

final sessionControllerProvider = NotifierProvider<SessionController, Session?>(
  SessionController.new,
);

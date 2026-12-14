import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/auth_interceptor.dart';
import 'package:mawid/core/storage/secure_store.dart';
import 'package:mawid/features/auth/data/dio_auth_repository.dart';
import 'package:mawid/features/auth/data/google_auth_client.dart';
import 'package:mawid/features/auth/domain/session.dart';

/// Keystore key of the refresh token — the only credential that is persisted.
const refreshTokenKey = 'auth.refresh_token';

/// Owns the signed-in [Session] (`null` = signed out) and its tokens.
///
/// Start-up restores the session: the stored refresh token is exchanged for a fresh pair, which
/// also re-validates it server-side. While that runs the state is loading and the router shows
/// a splash. Sign-in/up/out never set the state to loading (that would swap the form for the
/// splash and discard what the user typed); they throw an `AppFailure` on error instead.
class AuthNotifier extends AsyncNotifier<Session?> implements TokenAuthority {
  Future<String?>? _refreshing;

  SecureStore get _store => ref.read(secureStoreProvider);

  @override
  Future<Session?> build() async {
    final String? stored;
    try {
      stored = await _store.read(refreshTokenKey);
    } on Object {
      // An unreadable keystore (e.g. cleared browser storage) is the same as no session.
      return null;
    }
    if (stored == null) return null;

    try {
      final session = await ref.read(authRepositoryProvider).refresh(stored);
      await _store.write(refreshTokenKey, session.refreshToken);
      return session;
    } on AppFailure catch (failure) {
      // Only a server verdict ends the session. Offline at launch keeps the stored token, so
      // the next launch with a connection signs in again without a password.
      if (_isRejection(failure)) await _store.delete(refreshTokenKey);
      return null;
    }
  }

  @override
  String? get accessToken => state.valueOrNull?.accessToken;

  Future<void> signIn({required String email, required String password}) async {
    await _adopt(await ref.read(authRepositoryProvider).login(email: email, password: password));
  }

  Future<void> signUp({
    required String fullName,
    required String email,
    required String password,
    required String locale,
  }) async {
    await _adopt(
      await ref
          .read(authRepositoryProvider)
          .signup(fullName: fullName, email: email, password: password, locale: locale),
    );
  }

  /// Exchanges a Google ID token for a Mawid session (the API verifies the token).
  Future<void> signInWithGoogle({required String idToken, required String locale}) async {
    await _adopt(await ref.read(authRepositoryProvider).google(idToken: idToken, locale: locale));
  }

  /// One-tap demo sign-in (demo mode only): [role] is `PATIENT` or `DOCTOR`.
  Future<void> signInDemo({required String role}) async {
    await _adopt(await ref.read(authRepositoryProvider).demo(role: role));
  }

  /// Signs out locally first (instant UI), then revokes the refresh token server-side on a
  /// best-effort basis: a failed revoke must never trap the user in a session they left.
  /// Google's account choice is forgotten too, so a shared phone shows the picker again.
  Future<void> signOut() async {
    final session = state.valueOrNull;
    await _endSession();
    unawaited(ref.read(googleAuthClientProvider).signOut());
    if (session == null) return;
    try {
      await ref.read(authRepositoryProvider).logout(session.refreshToken);
    } on AppFailure {
      // The token still expires on its own (30 days) and reuse detection covers theft.
    }
  }

  @override
  Future<String?> refreshAccessToken() {
    final inFlight = _refreshing;
    if (inFlight != null) return inFlight;
    final fresh = _refresh().whenComplete(() => _refreshing = null);
    _refreshing = fresh;
    return fresh;
  }

  Future<String?> _refresh() async {
    final current = state.valueOrNull;
    if (current == null) return null;
    try {
      final next = await ref.read(authRepositoryProvider).refresh(current.refreshToken);
      await _adopt(next);
      return next.accessToken;
    } on AppFailure catch (failure) {
      // A rejected refresh token means the session is over: log out. A network blip is not.
      if (_isRejection(failure)) await _endSession();
      return null;
    }
  }

  Future<void> _adopt(Session session) async {
    await _store.write(refreshTokenKey, session.refreshToken);
    state = AsyncData(session);
  }

  Future<void> _endSession() async {
    state = const AsyncData(null);
    await _store.delete(refreshTokenKey);
  }

  bool _isRejection(AppFailure failure) => switch (failure.code) {
    AppErrorCode.unauthorized ||
    AppErrorCode.sessionExpired ||
    AppErrorCode.forbidden ||
    AppErrorCode.badRequest ||
    AppErrorCode.validationError => true,
    _ => false,
  };
}

/// Whether the sign-in screen offers "Try the demo as…" (the API is in demo mode). `false` while
/// loading and on any error, so a normal deployment never flashes the buttons.
final demoModeProvider = FutureProvider<bool>(
  (ref) => ref.watch(authRepositoryProvider).demoEnabled(),
);

final authNotifierProvider = AsyncNotifierProvider<AuthNotifier, Session?>(AuthNotifier.new);

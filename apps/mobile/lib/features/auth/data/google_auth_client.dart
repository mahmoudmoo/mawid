import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/data/google_web_button_stub.dart'
    if (dart.library.js_interop) 'package:mawid/features/auth/data/google_web_button_web.dart';

/// The Google half of "Continue with Google": gets a Google **ID token** for the API to verify.
/// The app never reads the token's claims; the server is the only judge of who it belongs to.
///
/// Two shapes, because Google allows two:
/// - Android: the app draws its own button and calls [signIn] (Credential Manager).
/// - Web: Google must draw the button itself ([webButton], GIS `renderButton`); tokens arrive on
///   [idTokens] when the user finishes Google's popup.
abstract interface class GoogleAuthClient {
  /// False when the build has no `GOOGLE_WEB_CLIENT_ID`: the UI hides Google sign-in entirely.
  bool get isEnabled;

  /// True where the app's own button may start the flow ([signIn]); false on web.
  bool get supportsButtonTap;

  /// Runs Google's account picker. Returns the ID token, or `null` when the user cancelled.
  /// Throws an [AppFailure] (`googleUnavailable`) when Google could not be reached or refused.
  Future<String?> signIn();

  /// ID tokens from the web button. Errors are [AppFailure]s; cancellations are not reported.
  Stream<String> get idTokens;

  /// Google's own button for the web, localized to [locale] (`en`/`ar`).
  Widget webButton({required String locale});

  /// Forgets the Google account choice, so the next sign-in shows the picker again.
  Future<void> signOut();
}

/// [GoogleAuthClient] over the `google_sign_in` plugin.
class PluginGoogleAuthClient implements GoogleAuthClient {
  PluginGoogleAuthClient({
    required String webClientId,
    GoogleSignIn? googleSignIn,
    bool isWeb = kIsWeb,
  }) : _webClientId = webClientId.trim(),
       _google = googleSignIn ?? GoogleSignIn.instance,
       _isWeb = isWeb;

  final String _webClientId;
  final GoogleSignIn _google;
  final bool _isWeb;
  Future<void>? _initialized;

  @override
  bool get isEnabled => _webClientId.isNotEmpty;

  @override
  bool get supportsButtonTap => !_isWeb;

  /// Web: the web client id is *the* client id. Android: it is the `serverClientId`, the
  /// audience Google puts in the ID token so our API accepts it; the Android client itself is
  /// matched by package name + signing-key SHA-1 in Google Cloud.
  Future<void> _ensureInitialized() =>
      _initialized ??= _google.initialize(
        clientId: _isWeb ? _webClientId : null,
        serverClientId: _isWeb ? null : _webClientId,
      );

  @override
  Future<String?> signIn() async {
    try {
      await _ensureInitialized();
      final account = await _google.authenticate();
      return _idTokenOf(account);
    } on GoogleSignInException catch (error) {
      if (_isCancellation(error)) return null;
      throw _failure(error);
    }
  }

  @override
  Stream<String> get idTokens async* {
    await _ensureInitialized();
    yield* _google.authenticationEvents
        .handleError((Object error) {
          if (error is GoogleSignInException && !_isCancellation(error)) throw _failure(error);
        }, test: (error) => error is GoogleSignInException)
        .where((event) => event is GoogleSignInAuthenticationEventSignIn)
        .map((event) => _idTokenOf((event as GoogleSignInAuthenticationEventSignIn).user));
  }

  @override
  Widget webButton({required String locale}) => FutureBuilder<void>(
    future: _ensureInitialized(),
    builder:
        (context, snapshot) =>
            snapshot.connectionState == ConnectionState.done && !snapshot.hasError
                ? buildGoogleWebButton(locale: locale)
                : const SizedBox(height: 44),
  );

  @override
  Future<void> signOut() async {
    if (!isEnabled) return;
    try {
      await _ensureInitialized();
      await _google.signOut();
    } on Object {
      // Best effort: our own session is already gone, which is what matters.
    }
  }

  String _idTokenOf(GoogleSignInAccount account) {
    final token = account.authentication.idToken;
    if (token == null || token.isEmpty) {
      throw const AppFailure(
        code: AppErrorCode.googleUnavailable,
        message: 'Google returned no ID token',
      );
    }
    return token;
  }

  // Only a deliberate cancel is silent; an interrupted flow is reported so the user can retry.
  bool _isCancellation(GoogleSignInException error) =>
      error.code == GoogleSignInExceptionCode.canceled;

  AppFailure _failure(GoogleSignInException error) => AppFailure(
    code: AppErrorCode.googleUnavailable,
    message: 'Google sign-in failed: ${error.code.name}',
  );
}

final googleAuthClientProvider = Provider<GoogleAuthClient>(
  (ref) => PluginGoogleAuthClient(webClientId: Env.googleWebClientId),
);

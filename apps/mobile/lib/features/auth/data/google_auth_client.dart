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
  /// Throws an [AppFailure] (`googleMisconfigured`, `googleInterrupted` or `googleUnavailable`)
  /// for every other outcome, with Google's raw code and text as its message.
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
      if (_isUserCancellation(error)) return null;
      throw googleFailureOf(error);
    } on AppFailure {
      rethrow;
    } on Object catch (error) {
      // Outside the plugin's contract (missing plugin, a class stripped from a release build):
      // still the user's failed sign-in, so it must be visible, with the raw cause attached.
      throw AppFailure(code: AppErrorCode.googleUnavailable, message: _clip('$error'));
    }
  }

  @override
  Stream<String> get idTokens async* {
    await _ensureInitialized();
    yield* _google.authenticationEvents
        .handleError((Object error) {
          if (error is GoogleSignInException && !_isUserCancellation(error)) {
            throw googleFailureOf(error);
          }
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

  /// Only a deliberate cancel is silent. On the web every `canceled` is the user closing
  /// Google's popup. On Android the plugin reports *any* Credential Manager cancellation as
  /// `canceled`, including Google refusing the app after an account was picked (Play Services
  /// status 16, e.g. "[16] Account reauth failed." for a package/SHA-1/client mismatch) — that
  /// was MAW-34's silent failure. A real dismissal carries Credential Manager's own text.
  bool _isUserCancellation(GoogleSignInException error) =>
      error.code == GoogleSignInExceptionCode.canceled &&
      (_isWeb || isUserCancelMessage(error.description));
}

/// Whether a Credential Manager cancellation message means the user dismissed the UI
/// (`androidx.credentials` reports "activity is cancelled by the user.", Play Services
/// "[16] Cancelled by user."). Anything else, including no message at all, is treated as a
/// failure so it can never vanish silently.
@visibleForTesting
bool isUserCancelMessage(String? description) =>
    description != null &&
    RegExp('cancell?ed by (the )?user', caseSensitive: false).hasMatch(description);

/// Maps a plugin error to a typed failure, keeping Google's raw code and text as the message so
/// the "details" line on screen names the exact cause.
@visibleForTesting
AppFailure googleFailureOf(GoogleSignInException error) => AppFailure(
  code: switch (error.code) {
    // A cancel that reaches here was not the user's (see _isUserCancellation): Google refused.
    GoogleSignInExceptionCode.canceled ||
    GoogleSignInExceptionCode.clientConfigurationError ||
    GoogleSignInExceptionCode.providerConfigurationError => AppErrorCode.googleMisconfigured,
    GoogleSignInExceptionCode.interrupted => AppErrorCode.googleInterrupted,
    _ => AppErrorCode.googleUnavailable,
  },
  message: _clip('google.${error.code.name}: ${error.description ?? 'no description'}'),
);

/// Platform messages can carry whole stack traces; a details line needs the first part only.
String _clip(String text) => text.length <= 300 ? text : '${text.substring(0, 300)}…';

final googleAuthClientProvider = Provider<GoogleAuthClient>(
  (ref) => PluginGoogleAuthClient(webClientId: Env.googleWebClientId),
);

import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

/// Friendly, localized text for a failed sign-in/sign-up. Branches on the error code, never on
/// the server's English message.
String authErrorMessage(AppLocalizations l10n, Object error) {
  final code = error is AppFailure ? error.code : null;
  return switch (code) {
    AppErrorCode.invalidCredentials => l10n.errorInvalidCredentials,
    AppErrorCode.emailTaken => l10n.errorEmailTaken,
    AppErrorCode.rateLimited => l10n.errorRateLimited,
    AppErrorCode.googleTokenInvalid || AppErrorCode.googleUnavailable => l10n.errorGoogleFailed,
    AppErrorCode.googleEmailUnverified => l10n.errorGoogleEmailUnverified,
    AppErrorCode.googleSignInDisabled => l10n.errorGoogleDisabled,
    AppErrorCode.googleMisconfigured => l10n.errorGoogleMisconfigured,
    AppErrorCode.googleInterrupted => l10n.errorGoogleInterrupted,
    AppErrorCode.network => l10n.errorNetwork,
    _ => l10n.errorGeneric,
  };
}

/// The raw cause shown under the friendly text (MAW-34): HTTP status, error code, the server's
/// or Google's own message, request id. Without it a failure on a user's phone can't be told
/// apart from any other. `null` for the user's own mistakes, where the friendly text is the
/// whole story.
String? authErrorDetails(Object error) => switch (error) {
  AppFailure(
    code: AppErrorCode.invalidCredentials ||
        AppErrorCode.emailTaken ||
        AppErrorCode.validationError ||
        AppErrorCode.rateLimited,
  ) =>
    null,
  final AppFailure failure => failure.diagnostics,
  _ => _clip('${error.runtimeType}: $error'),
};

String _clip(String text) => text.length <= 300 ? text : '${text.substring(0, 300)}…';

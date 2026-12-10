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
    AppErrorCode.network => l10n.errorNetwork,
    _ => l10n.errorGeneric,
  };
}

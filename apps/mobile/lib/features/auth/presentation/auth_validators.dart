import 'package:mawid/l10n/gen/app_localizations.dart';

/// Client-side checks that mirror the API's rules (`packages/shared/src/auth.ts`) so users get
/// instant feedback; the API still validates everything.
abstract final class AuthValidators {
  static const minPasswordLength = 8;
  static const minNameLength = 2;

  static final _email = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

  static String? name(AppLocalizations l10n, String? value) =>
      (value?.trim().length ?? 0) < minNameLength ? l10n.validationNameRequired : null;

  static String? email(AppLocalizations l10n, String? value) {
    final trimmed = value?.trim() ?? '';
    if (trimmed.isEmpty) return l10n.validationEmailRequired;
    return _email.hasMatch(trimmed) ? null : l10n.validationEmailInvalid;
  }

  /// Sign-in only needs presence: the length policy belongs to sign-up (the API does the same,
  /// so a "too short" message at login would leak the policy for nothing).
  static String? signInPassword(AppLocalizations l10n, String? value) =>
      (value ?? '').isEmpty ? l10n.validationPasswordRequired : null;

  static String? signUpPassword(AppLocalizations l10n, String? value) {
    if ((value ?? '').isEmpty) return l10n.validationPasswordRequired;
    return value!.length < minPasswordLength ? l10n.validationPasswordTooShort : null;
  }
}

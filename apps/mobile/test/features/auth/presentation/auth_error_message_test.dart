import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/presentation/auth_error_message.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

void main() {
  for (final locale in [const Locale('en'), const Locale('ar')]) {
    final l10n = lookupAppLocalizations(locale);

    test('Google device-side codes have their own ${locale.languageCode} text', () {
      expect(
        authErrorMessage(l10n, const AppFailure(code: AppErrorCode.googleMisconfigured)),
        l10n.errorGoogleMisconfigured,
      );
      expect(
        authErrorMessage(l10n, const AppFailure(code: AppErrorCode.googleInterrupted)),
        l10n.errorGoogleInterrupted,
      );
      expect(authErrorMessage(l10n, StateError('x')), l10n.errorGeneric);
    });
  }

  group('authErrorDetails', () {
    test("is null for the user's own mistakes", () {
      for (final code in [
        AppErrorCode.invalidCredentials,
        AppErrorCode.emailTaken,
        AppErrorCode.validationError,
        AppErrorCode.rateLimited,
      ]) {
        expect(authErrorDetails(AppFailure(code: code, statusCode: 400)), isNull);
      }
    });

    test('is the failure diagnostics otherwise', () {
      expect(
        authErrorDetails(const AppFailure(code: AppErrorCode.serviceBusy, statusCode: 503)),
        'HTTP 503 · SERVICE_BUSY',
      );
    });

    test('names the type of an unexpected error and clips long text', () {
      expect(authErrorDetails(StateError('boom')), 'StateError: Bad state: boom');
      final long = authErrorDetails(StateError('x' * 500))!;
      expect(long.length, 301);
      expect(long, endsWith('…'));
    });
  });
}

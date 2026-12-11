import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/network/app_failure.dart';

/// The text for a failed booking action. Branches on the error code only; the API's English
/// message is never shown (Standards §11).
String bookingFailureMessage(AppLocalizations l10n, Object error) {
  final code = error is AppFailure ? error.code : AppErrorCode.unknown;
  return switch (code) {
    AppErrorCode.slotTaken => l10n.bookSlotTaken,
    AppErrorCode.outsideWorkingHours || AppErrorCode.bookingTooSoon => l10n.bookTimeUnavailable,
    AppErrorCode.tooLateToCancel => l10n.errorTooLate,
    AppErrorCode.bookingNotActive => l10n.errorBookingNotActive,
    AppErrorCode.network => l10n.errorNetwork,
    _ => l10n.errorGeneric,
  };
}

import 'package:intl/intl.dart';
import 'package:mawid/core/l10n/l10n.dart';

/// Wall-clock formatting for the doctor screens. Latin digits in both languages, matching the
/// dashboard, so the same block reads identically on web and in the app.
extension TimeFormatX on AppLocalizations {
  /// `990` → `4:30 PM` / `4:30 م`.
  String clock(int minutes) {
    final total = minutes % (24 * 60);
    final hours24 = total ~/ 60;
    final hours12 = hours24 % 12 == 0 ? 12 : hours24 % 12;
    final rest = (total % 60).toString().padLeft(2, '0');
    return '$hours12:$rest ${hours24 < 12 ? timeAm : timePm}';
  }

  /// `2026-12-13` → `Sunday 13 December` / `الأحد 13 ديسمبر`. Only the names come from `intl`;
  /// the day number is written by hand because Arabic `intl` prints Arabic-Indic digits.
  String dayLabel(DateTime date) {
    final locale = localeName;
    final weekday = DateFormat.EEEE(locale).format(date);
    final month = DateFormat.MMMM(locale).format(date);
    return '$weekday ${date.day} $month';
  }
}

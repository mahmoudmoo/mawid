import 'package:intl/intl.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';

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

/// Wall-clock labels shared with the patient screens.
extension PatientTimeFormatX on AppLocalizations {
  /// `2026-12-10` → `Thu 10 Dec` / `الخميس 10 ديسمبر`-style short form (abbreviated names;
  /// the day number is written by hand to keep Latin digits).
  String shortDay(DateTime date) {
    final weekday = DateFormat.E(localeName).format(date);
    final month = DateFormat.MMM(localeName).format(date);
    return '$weekday ${date.day} $month';
  }

  /// Just the abbreviated weekday for the day chips (`Thu` / `خميس`).
  String weekdayShort(DateTime date) => DateFormat.E(localeName).format(date);
}

extension WhenLabelX on AppLocalizations {
  /// `Thu 10 Dec · 4:30 PM`, straight from the clinic wall time of a slot.
  String whenLabel(WallTime time) =>
      '${shortDay(DateTime.parse(time.date))} · ${clock(time.minutes)}';
}

import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';

void main() {
  // In the app the localization delegates load this; a plain unit test must do it itself.
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  const time = WallTime(date: '2026-12-10', minutes: 16 * 60 + 30);

  test('whenLabel reads like the prototype in English', () {
    final l10n = AppLocalizationsEn();

    expect(l10n.shortDay(DateTime(2026, 12, 10)), 'Thu 10 Dec');
    expect(l10n.weekdayShort(DateTime(2026, 12, 10)), 'Thu');
    expect(l10n.whenLabel(time), 'Thu 10 Dec · 4:30 PM');
  });

  test('whenLabel is localized in Arabic with Latin digits and the م suffix', () {
    final l10n = AppLocalizationsAr();
    final label = l10n.whenLabel(time);

    expect(label, endsWith('· 4:30 م'));
    expect(label, contains(' 10 '));
    expect(label, isNot(contains('Thu')));
    expect(label, isNot(matches(RegExp('[٠-٩]'))));
  });

  test('midnight and noon use the 12-hour clock', () {
    final l10n = AppLocalizationsEn();

    expect(l10n.clock(0), '12:00 AM');
    expect(l10n.clock(12 * 60), '12:00 PM');
  });
}

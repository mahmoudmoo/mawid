import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/doctor/domain/week_stats.dart';

void main() {
  test('compares by value', () {
    const a = WeekStats(week: '2026-W50', bookings: 1, viaAssistant: 0, noShowPct: null);
    const b = WeekStats(week: '2026-W50', bookings: 1, viaAssistant: 0, noShowPct: null);
    expect(a, b);
    expect(a.hashCode, b.hashCode);
    expect(
      a,
      isNot(const WeekStats(week: '2026-W50', bookings: 2, viaAssistant: 0, noShowPct: null)),
    );
  });
}

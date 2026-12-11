import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';

void main() {
  group('WallTime.parse', () {
    test('reads the clinic wall clock without converting time zones', () {
      expect(
        WallTime.parse('2026-12-12T16:00:00+02:00'),
        const WallTime(date: '2026-12-12', minutes: 960),
      );
      // Under DST the offset is +03:00 but the printed clock is still the clinic's.
      expect(
        WallTime.parse('2026-07-02T16:30:00+03:00'),
        const WallTime(date: '2026-07-02', minutes: 990),
      );
    });

    test('rejects something that is not an instant', () {
      expect(() => WallTime.parse('tomorrow'), throwsFormatException);
    });

    test('has value equality', () {
      expect(
        const WallTime(date: '2026-12-12', minutes: 60).hashCode,
        const WallTime(date: '2026-12-12', minutes: 60).hashCode,
      );
    });
  });

  test('TimeOffBlock.fromJson reads the API shape', () {
    final block = TimeOffBlock.fromJson(const {
      'id': 't1',
      'startsAt': '2026-12-13T16:00:00+02:00',
      'endsAt': '2026-12-13T18:00:00+02:00',
      'reason': null,
    });
    expect(block.id, 't1');
    expect(block.start.minutes, 960);
    expect(block.end.minutes, 1080);
    expect(block.reason, isNull);
  });

  group('TimeOffDay', () {
    final day = TimeOffDay.fromJson(const {
      'date': '2026-07-02',
      'weekday': 4,
      'offset': '+03:00',
      'open': true,
    });

    test('builds an instant with the clinic offset of that day (DST aware)', () {
      expect(day.instantAt(16 * 60), '2026-07-02T16:00:00+03:00');
      expect(day.instantAt(9 * 60 + 30), '2026-07-02T09:30:00+03:00');
    });

    test('exposes the calendar date', () {
      expect(day.calendarDate, DateTime.utc(2026, 7, 2));
    });
  });
}

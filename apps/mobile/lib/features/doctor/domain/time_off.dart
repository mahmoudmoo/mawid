import 'package:flutter/foundation.dart';

/// A clinic wall-clock moment, read straight out of an API instant such as
/// `2026-12-12T16:00:00+02:00`. The API writes instants in the clinic's own offset, so the app
/// never converts time zones: the doctor sees exactly what the dashboard shows.
@immutable
class WallTime {
  const WallTime({required this.date, required this.minutes});

  /// Parses `YYYY-MM-DDTHH:MM…`. Anything else is a contract break, not user input.
  factory WallTime.parse(String instant) {
    final match = _pattern.firstMatch(instant);
    if (match == null) throw FormatException('Not an ISO instant', instant);
    return WallTime(
      date: match.group(1)!,
      minutes: int.parse(match.group(2)!) * 60 + int.parse(match.group(3)!),
    );
  }

  static final _pattern = RegExp(r'^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})');

  /// `YYYY-MM-DD` in the clinic's time zone.
  final String date;

  /// Minutes since local midnight.
  final int minutes;

  @override
  bool operator ==(Object other) =>
      other is WallTime && other.date == date && other.minutes == minutes;

  @override
  int get hashCode => Object.hash(date, minutes);
}

/// One blocked period of the signed-in doctor.
@immutable
class TimeOffBlock {
  const TimeOffBlock({required this.id, required this.start, required this.end, this.reason});

  factory TimeOffBlock.fromJson(Map<String, dynamic> json) => TimeOffBlock(
    id: json['id'] as String,
    start: WallTime.parse(json['startsAt'] as String),
    end: WallTime.parse(json['endsAt'] as String),
    reason: json['reason'] as String?,
  );

  final String id;
  final WallTime start;
  final WallTime end;
  final String? reason;
}

/// A day the doctor may block. [offset] is the clinic's UTC offset that day (`+02:00`), so the
/// app can write `startsAt`/`endsAt` without any time-zone logic of its own (DST included).
@immutable
class TimeOffDay {
  const TimeOffDay({
    required this.date,
    required this.weekday,
    required this.offset,
    required this.open,
  });

  factory TimeOffDay.fromJson(Map<String, dynamic> json) => TimeOffDay(
    date: json['date'] as String,
    weekday: json['weekday'] as int,
    offset: json['offset'] as String,
    open: json['open'] as bool,
  );

  final String date;

  /// 0 = Sunday … 6 = Saturday.
  final int weekday;
  final String offset;

  /// Whether the doctor works that weekday. Closed days cannot be picked.
  final bool open;

  /// The year, month and day as a calendar date (no time zone involved).
  DateTime get calendarDate {
    final parts = date.split('-').map(int.parse).toList();
    return DateTime.utc(parts[0], parts[1], parts[2]);
  }

  /// `2026-12-12T16:00:00+02:00` for [minutes] since local midnight on this day.
  String instantAt(int minutes) {
    final hh = (minutes ~/ 60).toString().padLeft(2, '0');
    final mm = (minutes % 60).toString().padLeft(2, '0');
    return '${date}T$hh:$mm:00$offset';
  }
}

/// The result of blocking a period.
@immutable
class BlockResult {
  const BlockResult({required this.affectedBookings});

  /// Confirmed bookings that overlap the new block and now need rescheduling.
  final int affectedBookings;
}

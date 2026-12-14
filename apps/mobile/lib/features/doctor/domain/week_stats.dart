import 'package:flutter/foundation.dart';

/// The signed-in doctor's current clinic week (`GET /doctor/stats/week`).
@immutable
class WeekStats {
  const WeekStats({
    required this.week,
    required this.bookings,
    required this.viaAssistant,
    required this.noShowPct,
  });

  /// Reads the API answer. A missing or mistyped field is a contract break, not user input.
  factory WeekStats.fromJson(Map<String, dynamic> json) => WeekStats(
    week: json['week'] as String,
    bookings: json['bookings'] as int,
    viaAssistant: json['viaAssistant'] as int,
    noShowPct: (json['noShowPct'] as num?)?.toDouble(),
  );

  /// ISO week label such as `2026-W50`.
  final String week;
  final int bookings;
  final int viaAssistant;

  /// No-shows as a percentage of visits that have an outcome; null until there is one.
  final double? noShowPct;

  @override
  bool operator ==(Object other) =>
      other is WeekStats &&
      other.week == week &&
      other.bookings == bookings &&
      other.viaAssistant == viaAssistant &&
      other.noShowPct == noShowPct;

  @override
  int get hashCode => Object.hash(week, bookings, viaAssistant, noShowPct);
}

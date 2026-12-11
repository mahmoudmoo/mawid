import 'package:flutter/foundation.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';

/// One visit-length slot. [startsAt] is the API's instant in the clinic offset and is what a
/// booking is made with; [time] is its wall-clock reading (the app never converts time zones).
@immutable
class Slot {
  const Slot({required this.startsAt, required this.time, required this.available});

  factory Slot.fromJson(Map<String, dynamic> json) {
    final startsAt = json['startsAt'];
    final available = json['available'];
    if (startsAt is! String || available is! bool) {
      throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed slot payload');
    }
    return Slot(startsAt: startsAt, time: WallTime.parse(startsAt), available: available);
  }

  final String startsAt;
  final WallTime time;

  /// `false` when a confirmed booking already holds it (shown crossed out).
  final bool available;
}

/// One calendar day of a doctor, clinic-local.
@immutable
class AvailabilityDay {
  const AvailabilityDay({required this.date, required this.closed, required this.slots});

  factory AvailabilityDay.fromJson(Map<String, dynamic> json) {
    final date = json['date'];
    final closed = json['closed'];
    final slots = json['slots'];
    if (date is! String || closed is! bool || slots is! List<dynamic>) {
      throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed day payload');
    }
    return AvailabilityDay(
      date: date,
      closed: closed,
      slots: [for (final s in slots) Slot.fromJson(s as Map<String, dynamic>)],
    );
  }

  /// `YYYY-MM-DD`.
  final String date;

  /// The doctor has no working hours that weekday.
  final bool closed;
  final List<Slot> slots;

  bool get hasFreeSlot => slots.any((s) => s.available);
}

/// A doctor's days, as returned by `GET /doctors/:id/availability`.
@immutable
class DoctorAvailability {
  const DoctorAvailability({required this.days});

  factory DoctorAvailability.fromJson(Object? json) {
    if (json is Map<String, dynamic> && json['days'] is List<dynamic>) {
      return DoctorAvailability(
        days: [
          for (final d in json['days'] as List<dynamic>)
            AvailabilityDay.fromJson(d as Map<String, dynamic>),
        ],
      );
    }
    throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed availability payload');
  }

  final List<AvailabilityDay> days;

  /// The earliest free slot with its day, or `null` when nothing is free in the window.
  ({AvailabilityDay day, Slot slot})? get nextFree {
    for (final day in days) {
      for (final slot in day.slots) {
        if (slot.available) return (day: day, slot: slot);
      }
    }
    return null;
  }

  /// The first day that still has a free slot (the day the picker opens on).
  AvailabilityDay? get firstBookableDay {
    for (final day in days) {
      if (day.hasFreeSlot) return day;
    }
    return null;
  }

  AvailabilityDay? dayOf(String date) {
    for (final day in days) {
      if (day.date == date) return day;
    }
    return null;
  }
}

import 'package:flutter/foundation.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';

/// One visit on the doctor's day (`StaffBookingSchema` in `packages/shared`, the fields the
/// "Today" screen needs).
@immutable
class DoctorBooking {
  const DoctorBooking({
    required this.id,
    required this.code,
    required this.status,
    required this.source,
    required this.startsAt,
    required this.endsAt,
    required this.patientName,
  });

  factory DoctorBooking.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final id = json['id'];
      final code = json['code'];
      final startsAt = json['startsAt'];
      final endsAt = json['endsAt'];
      final patient = json['patient'];
      final name = patient is Map<String, dynamic> ? patient['fullName'] : null;
      if (id is String &&
          code is String &&
          startsAt is String &&
          endsAt is String &&
          name is String) {
        return DoctorBooking(
          id: id,
          code: code,
          status: BookingStatus.fromWire(json['status']),
          source: BookingSource.fromWire(json['source']),
          startsAt: startsAt,
          endsAt: endsAt,
          patientName: name,
        );
      }
    }
    throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed booking payload');
  }

  final String id;
  final String code;
  final BookingStatus status;
  final BookingSource source;

  /// Instants in the clinic's offset (`2026-12-13T16:00:00+02:00`).
  final String startsAt;
  final String endsAt;
  final String patientName;

  /// Clinic wall time of the start; the app never converts time zones.
  WallTime get time => WallTime.parse(startsAt);

  DateTime get startInstant => DateTime.parse(startsAt);

  DateTime get endInstant => DateTime.parse(endsAt);

  /// A visit can only be marked once it has begun (the API answers `BOOKING_NOT_STARTED`
  /// otherwise; this only decides whether the buttons are enabled).
  bool hasStarted(DateTime now) => !startInstant.isAfter(now);

  DoctorBooking withStatus(BookingStatus next) => DoctorBooking(
    id: id,
    code: code,
    status: next,
    source: source,
    startsAt: startsAt,
    endsAt: endsAt,
    patientName: patientName,
  );
}

/// The three tiles above the list.
@immutable
class DayStats {
  const DayStats({required this.total, required this.seen, required this.left});

  /// Everything on the day's list (cancelled visits are not on it).
  final int total;

  /// Marked attended.
  final int seen;

  /// Still confirmed: not marked either way yet.
  final int left;
}

DayStats statsOf(List<DoctorBooking> bookings) => DayStats(
  total: bookings.length,
  seen: bookings.where((b) => b.status == BookingStatus.attended).length,
  left: bookings.where((b) => b.status == BookingStatus.confirmed).length,
);

/// The first confirmed visit that is not over yet: its slot (start plus the visit length, that
/// is `endsAt`) has not fully passed at [now]. A visit that is running late stays "next" until
/// the doctor marks it. [now] is injected so tests never depend on the wall clock.
DoctorBooking? nextPatient(List<DoctorBooking> bookings, DateTime now) {
  final pending =
      bookings
          .where((b) => b.status == BookingStatus.confirmed && b.endInstant.isAfter(now))
          .toList()
        ..sort((a, b) => a.startInstant.compareTo(b.startInstant));
  return pending.firstOrNull;
}

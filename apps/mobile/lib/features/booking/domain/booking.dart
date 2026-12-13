import 'package:flutter/foundation.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';

/// A patient may cancel or reschedule until this long before the visit (mirrors the API's
/// `CANCEL_WINDOW_HOURS`; the API stays the authority, this only decides what the UI offers).
const Duration cancelWindow = Duration(hours: 2);

enum BookingStatus {
  confirmed('CONFIRMED'),
  cancelled('CANCELLED'),
  attended('ATTENDED'),
  noShow('NO_SHOW'),
  completed('COMPLETED');

  const BookingStatus(this.wire);

  final String wire;

  static BookingStatus fromWire(Object? value) => values.firstWhere(
    (s) => s.wire == value,
    orElse: () => throw const AppFailure(code: AppErrorCode.unknown, message: 'Unknown status'),
  );
}

enum BookingSource {
  app('APP'),
  agent('AGENT'),
  phone('PHONE');

  const BookingSource(this.wire);

  final String wire;

  static BookingSource fromWire(Object? value) => values.firstWhere(
    (s) => s.wire == value,
    orElse: () => throw const AppFailure(code: AppErrorCode.unknown, message: 'Unknown source'),
  );
}

/// Which list of `GET /bookings/me` to read.
enum BookingList { upcoming, past }

String? _movedToStartsAt(Object? json) {
  if (json is Map<String, dynamic>) {
    final startsAt = json['startsAt'];
    if (startsAt is String) return startsAt;
  }
  return null;
}

/// A booking as its patient sees it (`BookingSchema` in `packages/shared`).
@immutable
class Booking {
  const Booking({
    required this.id,
    required this.code,
    required this.status,
    required this.source,
    required this.startsAt,
    required this.doctorId,
    required this.doctorNameEn,
    required this.doctorNameAr,
    required this.specialty,
    required this.feeEgp,
    this.needsReschedule = false,
    this.rescheduledToStartsAt,
  });

  factory Booking.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final id = json['id'];
      final code = json['code'];
      final startsAt = json['startsAt'];
      final doctor = json['doctor'];
      if (id is String && code is String && startsAt is String && doctor is Map<String, dynamic>) {
        final doctorId = doctor['id'];
        final nameEn = doctor['nameEn'];
        final nameAr = doctor['nameAr'];
        final fee = doctor['feeEgp'];
        if (doctorId is String && nameEn is String && nameAr is String && fee is int) {
          return Booking(
            id: id,
            code: code,
            status: BookingStatus.fromWire(json['status']),
            source: BookingSource.fromWire(json['source']),
            startsAt: startsAt,
            doctorId: doctorId,
            doctorNameEn: nameEn,
            doctorNameAr: nameAr,
            specialty: Specialty.fromJson(doctor['specialty']),
            feeEgp: fee,
            needsReschedule: json['needsReschedule'] == true,
            rescheduledToStartsAt: _movedToStartsAt(json['rescheduledTo']),
          );
        }
      }
    }
    throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed booking payload');
  }

  final String id;

  /// Human-friendly reference, e.g. `MW-2041`.
  final String code;
  final BookingStatus status;
  final BookingSource source;

  /// Instant in the clinic's offset (`2026-12-13T16:00:00+02:00`).
  final String startsAt;
  final String doctorId;
  final String doctorNameEn;
  final String doctorNameAr;
  final Specialty specialty;
  final int feeEgp;

  /// The doctor's time off now overlaps this visit.
  final bool needsReschedule;

  /// Start of the booking that replaced this one when the patient moved it (this one is then
  /// cancelled by the API, but it was moved, not withdrawn); `null` otherwise.
  final String? rescheduledToStartsAt;

  /// Cancelled only because it was moved to another time.
  bool get wasRescheduled => status == BookingStatus.cancelled && rescheduledToStartsAt != null;

  /// Clinic wall time of the replacement visit, when [wasRescheduled].
  WallTime? get rescheduledToTime {
    final startsAt = rescheduledToStartsAt;
    return startsAt == null ? null : WallTime.parse(startsAt);
  }

  String doctorName(String languageCode) => languageCode == 'ar' ? doctorNameAr : doctorNameEn;

  /// Clinic wall time of the visit; the app never converts time zones.
  WallTime get time => WallTime.parse(startsAt);

  /// The absolute moment the visit starts.
  DateTime get startInstant => DateTime.parse(startsAt);

  /// Whether the patient can still cancel or move it at [now]: confirmed and more than
  /// [cancelWindow] away.
  bool canChange(DateTime now) =>
      status == BookingStatus.confirmed && startInstant.difference(now) > cancelWindow;
}

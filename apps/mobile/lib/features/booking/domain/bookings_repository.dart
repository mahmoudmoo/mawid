import 'package:mawid/features/booking/domain/booking.dart';

/// The patient's bookings. Every failure is an `AppFailure`.
abstract interface class BookingsRepository {
  /// Books [startsAt] with [doctorId]. [idempotencyKey] makes a retry of the same attempt
  /// return the original booking instead of creating a second one.
  Future<Booking> create({
    required String doctorId,
    required String startsAt,
    required String idempotencyKey,
  });

  Future<List<Booking>> mine(BookingList list);

  Future<Booking> cancel(String id);

  /// Moves the booking to [startsAt] with the same doctor; returns the new booking.
  Future<Booking> reschedule(String id, {required String startsAt});
}

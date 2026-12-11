import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';

/// The signed-in doctor's own visits. The API derives the doctor from the token. Every failure
/// is an `AppFailure`.
abstract interface class DoctorBookingsRepository {
  /// Visits of [date] (`YYYY-MM-DD`, clinic day); `null` asks for the clinic's today. Cancelled
  /// visits are not included.
  Future<List<DoctorBooking>> forDay({String? date});

  /// Marks [id] [BookingStatus.attended] or [BookingStatus.noShow], or back to
  /// [BookingStatus.confirmed] (undo); returns the booking as the server now has it.
  Future<DoctorBooking> setStatus(String id, BookingStatus status);
}

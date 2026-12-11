import 'package:mawid/features/booking/domain/availability.dart';

// A single-method interface on purpose: it is the seam tests replace (more methods arrive with
// bookings in MAW-16).
// ignore: one_member_abstracts
abstract interface class AvailabilityRepository {
  /// A doctor's slots for [days] days starting today (clinic time).
  Future<DoctorAvailability> forDoctor(String doctorId, {int days});
}

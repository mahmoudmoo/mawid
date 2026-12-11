import 'package:mawid/features/doctors/domain/doctor.dart';

/// The clinic's bookable doctors and the specialty catalogue, as a patient sees them.
abstract interface class DoctorsRepository {
  Future<List<Specialty>> specialties();

  /// Doctors accepting bookings; [specialtyKey] narrows to one specialty.
  Future<List<Doctor>> doctors({String? specialtyKey});

  Future<Doctor> doctor(String id);
}

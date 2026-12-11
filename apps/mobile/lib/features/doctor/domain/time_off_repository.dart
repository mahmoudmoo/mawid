import 'package:mawid/features/doctor/domain/time_off.dart';

/// The signed-in doctor's own time off (`/doctor/time-off`). The API derives the doctor from the
/// token, so nothing here ever names another doctor.
abstract interface class TimeOffRepository {
  /// Blocks that have not ended yet, soonest first.
  Future<List<TimeOffBlock>> list();

  /// The next days with their clinic UTC offset and whether the doctor works that weekday.
  Future<List<TimeOffDay>> days();

  /// Blocks `[startsAt, endsAt)`; both are ISO instants with an offset.
  Future<BlockResult> block({required String startsAt, required String endsAt, String? reason});

  Future<void> unblock(String id);
}

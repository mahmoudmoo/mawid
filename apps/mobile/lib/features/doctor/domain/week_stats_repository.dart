import 'package:mawid/features/doctor/domain/week_stats.dart';

/// The signed-in doctor's own weekly numbers. The API derives the doctor from the token.
// ignore: one_member_abstracts
abstract interface class WeekStatsRepository {
  Future<WeekStats> week();
}

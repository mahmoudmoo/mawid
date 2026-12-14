import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/features/doctor/data/dio_week_stats_repository.dart';
import 'package:mawid/features/doctor/domain/week_stats.dart';

/// This week's numbers. Auto-disposed so opening the tab shows the server's current answer
/// (the API caches it for a minute).
final AutoDisposeFutureProvider<WeekStats> weekStatsProvider =
    FutureProvider.autoDispose<WeekStats>((ref) => ref.watch(weekStatsRepositoryProvider).week());

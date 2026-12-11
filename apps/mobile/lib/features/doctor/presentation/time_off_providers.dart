import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/features/doctor/data/dio_time_off_repository.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';

/// Upcoming blocks. Auto-disposed so opening the tab always shows the server's current list.
final AutoDisposeFutureProvider<List<TimeOffBlock>> timeOffListProvider =
    FutureProvider.autoDispose<List<TimeOffBlock>>(
      (ref) => ref.watch(timeOffRepositoryProvider).list(),
    );

/// The next days (with offsets) the doctor can block.
final AutoDisposeFutureProvider<List<TimeOffDay>> timeOffDaysProvider =
    FutureProvider.autoDispose<List<TimeOffDay>>(
      (ref) => ref.watch(timeOffRepositoryProvider).days(),
    );

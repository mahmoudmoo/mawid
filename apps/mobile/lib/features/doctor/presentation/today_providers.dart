import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/data/dio_doctor_bookings_repository.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';

/// Which day the doctor looks at, relative to today: -1 yesterday, 0 today, 1 tomorrow.
final StateProvider<int> dayOffsetProvider = StateProvider<int>((ref) => 0);

/// The clinic day [offset] days from [now], as `YYYY-MM-DD`. Only used for yesterday and
/// tomorrow: today is requested without a date so the clinic's own clock decides what "today"
/// is, whatever time zone the phone is in.
String dateForOffset(DateTime now, int offset) {
  final day = DateTime.utc(now.year, now.month, now.day + offset);
  String two(int v) => v.toString().padLeft(2, '0');
  return '${day.year.toString().padLeft(4, '0')}-${two(day.month)}-${two(day.day)}';
}

/// The doctor's visits of one day with optimistic attendance marking.
///
/// Auto-disposed so leaving the app (sign-out) drops the previous doctor's patients. Reloading
/// keeps the old list on screen (Riverpod keeps the previous value while the new one loads),
/// which is what makes the 60-second refresh silent.
class DayScheduleNotifier extends AutoDisposeFamilyAsyncNotifier<List<DoctorBooking>, int> {
  bool _disposed = false;

  @override
  Future<List<DoctorBooking>> build(int arg) async {
    ref.onDispose(() => _disposed = true);
    final date = arg == 0 ? null : dateForOffset(ref.read(clockProvider)(), arg);
    final bookings = await ref.watch(doctorBookingsRepositoryProvider).forDay(date: date);
    return _sorted(bookings);
  }

  static List<DoctorBooking> _sorted(List<DoctorBooking> bookings) =>
      [...bookings]..sort((a, b) => a.startInstant.compareTo(b.startInstant));

  List<DoctorBooking> _replace(List<DoctorBooking> list, DoctorBooking booking) => [
    for (final b in list) b.id == booking.id ? booking : b,
  ];

  /// Marks [id] as [status] (or undoes with [BookingStatus.confirmed]).
  ///
  /// The tiles and the pill change immediately; if the API refuses, only that visit goes back
  /// to what it was (a refresh that landed meanwhile is kept) and the failure is returned for
  /// the screen to explain. Returns `null` on success.
  Future<AppFailure?> mark(String id, BookingStatus status) async {
    final before = state.valueOrNull;
    final original = before?.where((b) => b.id == id).firstOrNull;
    if (before == null || original == null || original.status == status) return null;

    state = AsyncData(_replace(before, original.withStatus(status)));
    try {
      final saved = await ref.read(doctorBookingsRepositoryProvider).setStatus(id, status);
      if (!_disposed) state = AsyncData(_replace(state.valueOrNull ?? before, saved));
      return null;
    } on AppFailure catch (failure) {
      if (_disposed) return failure;
      state = AsyncData(_replace(state.valueOrNull ?? before, original));
      if (failure.code == AppErrorCode.bookingNotActive ||
          failure.code == AppErrorCode.bookingNotStarted) {
        // The list is out of date (changed elsewhere, or the phone's clock runs ahead).
        ref.invalidateSelf();
      }
      return failure;
    }
  }
}

final AutoDisposeAsyncNotifierProviderFamily<DayScheduleNotifier, List<DoctorBooking>, int>
dayScheduleProvider = AsyncNotifierProvider.autoDispose
    .family<DayScheduleNotifier, List<DoctorBooking>, int>(DayScheduleNotifier.new);

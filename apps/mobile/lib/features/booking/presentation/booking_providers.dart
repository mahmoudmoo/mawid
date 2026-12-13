import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/request_id.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mawid/features/booking/data/dio_bookings_repository.dart';
import 'package:mawid/features/booking/domain/availability.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctors/data/dio_doctors_repository.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';

/// How many days the day picker (and "next free") looks ahead.
const int bookingWindowDays = 14;

/// The signed-in user's id, or `null` when signed out. Every cache below watches it, so signing
/// out (or in as someone else) never shows the previous user's data.
final _userIdProvider = Provider<String?>(
  (ref) => ref.watch(authNotifierProvider.select((a) => a.valueOrNull?.user.id)),
);

/// Result of a request that must not be sent: the screen asking for it is already leaving.
///
/// Signing out re-runs these providers while Home is still on screen for a few frames. Calling
/// the API then would be unauthenticated and, if the app is torn down meanwhile, aborted with an
/// error nobody listens to. A future that never completes keeps the screen in "loading" until the
/// router replaces it.
Future<T> _whenSignedIn<T>(Ref ref, Future<T> Function() request) {
  if (ref.watch(_userIdProvider) == null) return Completer<T>().future;
  return request();
}

/// The specialty catalogue. Kept for the session; pull-to-refresh invalidates it.
final FutureProvider<List<Specialty>> specialtiesProvider = FutureProvider<List<Specialty>>((ref) {
  final repository = ref.watch(doctorsRepositoryProvider);
  return _whenSignedIn(ref, repository.specialties);
});

/// Bookable doctors of one specialty (`null` = all), cached per specialty for the session.
final FutureProviderFamily<List<Doctor>, String?> doctorsProvider =
    FutureProvider.family<List<Doctor>, String?>((ref, specialtyKey) {
      final repository = ref.watch(doctorsRepositoryProvider);
      return _whenSignedIn(ref, () => repository.doctors(specialtyKey: specialtyKey));
    });

/// One doctor (profile header).
final FutureProviderFamily<Doctor, String> doctorProvider = FutureProvider.family<Doctor, String>((
  ref,
  id,
) {
  final repository = ref.watch(doctorsRepositoryProvider);
  return _whenSignedIn(ref, () => repository.doctor(id));
});

/// A doctor's slots for the next [bookingWindowDays] days. Shared by the Home card ("next free")
/// and the profile (day chips and time grid), so one request serves both.
final FutureProviderFamily<DoctorAvailability, String> availabilityProvider =
    FutureProvider.family<DoctorAvailability, String>((ref, doctorId) {
      final repository = ref.watch(availabilityRepositoryProvider);
      return _whenSignedIn(ref, () => repository.forDoctor(doctorId, days: bookingWindowDays));
    });

/// The specialty chip selected on Home (`null` = All).
final StateProvider<String?> selectedSpecialtyProvider = StateProvider<String?>((ref) => null);

/// What the patient has picked on a doctor's profile.
@immutable
class SlotSelection {
  const SlotSelection({this.date, this.slot});

  /// Picked day (`YYYY-MM-DD`); `null` until the patient taps a chip (the first bookable day
  /// is shown meanwhile).
  final String? date;

  /// Picked slot's `startsAt`; always belongs to [date].
  final String? slot;
}

/// Day and slot selection of one doctor's profile. Picking another day clears the slot, so the
/// "Book" button can never name a time of a day that is not shown.
class SlotSelectionNotifier extends AutoDisposeFamilyNotifier<SlotSelection, String> {
  @override
  SlotSelection build(String arg) => const SlotSelection();

  void pickDay(String date) => state = SlotSelection(date: date);

  void pickSlot(String date, String startsAt) => state = SlotSelection(date: date, slot: startsAt);
}

final AutoDisposeNotifierProviderFamily<SlotSelectionNotifier, SlotSelection, String>
slotSelectionProvider = NotifierProvider.autoDispose
    .family<SlotSelectionNotifier, SlotSelection, String>(SlotSelectionNotifier.new);

/// The patient's confirmed bookings that are not over yet, soonest first.
final FutureProvider<List<Booking>> upcomingBookingsProvider = FutureProvider<List<Booking>>((ref) {
  final repository = ref.watch(bookingsRepositoryProvider);
  return _whenSignedIn(ref, () => repository.mine(BookingList.upcoming));
});

/// Everything else: finished, cancelled, attended, no-show.
final FutureProvider<List<Booking>> pastBookingsProvider = FutureProvider<List<Booking>>((ref) {
  final repository = ref.watch(bookingsRepositoryProvider);
  return _whenSignedIn(ref, () => repository.mine(BookingList.past));
});

/// Both lists are stale after any change of a booking.
void refreshBookings(void Function(ProviderOrFamily provider) invalidate) {
  invalidate(upcomingBookingsProvider);
  invalidate(pastBookingsProvider);
}

/// Every doctor's slots are stale after a booking is created, moved or cancelled: the slot taken
/// (or freed) shows in the profile's picker and in Home's "next free". The family is invalidated
/// as a whole, so cached doctors that are not on screen reload on their next read.
void refreshAvailability(void Function(ProviderOrFamily provider) invalidate) {
  invalidate(availabilityProvider);
}

/// Cancel and reschedule. Each refreshes both lists, which also re-syncs the reminders.
class BookingActions {
  BookingActions(this._ref);

  final Ref _ref;

  /// Cancels [id]. Throws an `AppFailure` (`TOO_LATE_TO_CANCEL` inside the 2-hour window,
  /// `BOOKING_NOT_ACTIVE` when it was already cancelled).
  Future<void> cancel(String id) async {
    await _ref.read(bookingsRepositoryProvider).cancel(id);
    refreshBookings(_ref.invalidate);
    refreshAvailability(_ref.invalidate);
  }

  /// Moves [id] to [startsAt]; returns the new booking. Throws `SLOT_TAKEN` when someone else
  /// got the time first.
  Future<Booking> reschedule(String id, {required String startsAt}) async {
    final moved = await _ref.read(bookingsRepositoryProvider).reschedule(id, startsAt: startsAt);
    refreshBookings(_ref.invalidate);
    refreshAvailability(_ref.invalidate);
    return moved;
  }
}

final bookingActionsProvider = Provider<BookingActions>(BookingActions.new);

/// The slot the confirm screen is about.
typedef ConfirmArgs = ({String doctorId, String startsAt});

/// State of one confirm screen.
@immutable
class ConfirmState {
  const ConfirmState({this.submitting = false, this.booked, this.failure});

  final bool submitting;

  /// Set once the API created the booking.
  final Booking? booked;

  /// The last attempt's failure; cleared by the next attempt.
  final AppFailure? failure;
}

/// Books one slot.
///
/// The `Idempotency-Key` is generated once, when the screen opens, and reused by every attempt
/// from it: a double tap, or a retry after the connection dropped mid-request (the booking may
/// already exist), returns the original booking instead of creating a second. The notifier is
/// auto-disposed with the screen, so booking again later uses a new key.
class ConfirmNotifier extends AutoDisposeFamilyNotifier<ConfirmState, ConfirmArgs> {
  late final String _idempotencyKey = newRequestId();

  /// Exposed for tests.
  @visibleForTesting
  String get idempotencyKey => _idempotencyKey;

  @override
  ConfirmState build(ConfirmArgs arg) => const ConfirmState();

  Future<void> confirm() async {
    if (state.submitting || state.booked != null) return;
    state = const ConfirmState(submitting: true);
    try {
      final booking = await ref
          .read(bookingsRepositoryProvider)
          .create(doctorId: arg.doctorId, startsAt: arg.startsAt, idempotencyKey: _idempotencyKey);
      refreshBookings(ref.invalidate);
      refreshAvailability(ref.invalidate);
      state = ConfirmState(booked: booking);
    } on AppFailure catch (failure) {
      if (failure.code == AppErrorCode.slotTaken ||
          failure.code == AppErrorCode.outsideWorkingHours ||
          failure.code == AppErrorCode.bookingTooSoon) {
        // The picker's slots are out of date: reload them and drop the pick.
        ref
          ..invalidate(availabilityProvider(arg.doctorId))
          ..invalidate(slotSelectionProvider(arg.doctorId));
      }
      state = ConfirmState(failure: failure);
    }
  }
}

final AutoDisposeNotifierProviderFamily<ConfirmNotifier, ConfirmState, ConfirmArgs>
confirmProvider = NotifierProvider.autoDispose.family<ConfirmNotifier, ConfirmState, ConfirmArgs>(
  ConfirmNotifier.new,
);

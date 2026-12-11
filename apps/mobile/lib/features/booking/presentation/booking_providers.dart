import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mawid/features/booking/domain/availability.dart';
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

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../support/pump_until.dart';

/// Page object for the success screen and the My bookings tab.
class BookingsRobot {
  BookingsRobot(this.tester, this.locale, this.container);

  final WidgetTester tester;
  final Locale locale;
  final ProviderContainer container;

  AppLocalizations get _l10n => lookupAppLocalizations(locale);

  /// From the success screen: opens My bookings and waits for the list.
  Future<void> openFromSuccess() async {
    await tester.tap(find.byKey(const Key('view-bookings-button')));
    await tester.pumpAndSettle();
    await pumpUntilFound(tester, find.byKey(const Key('bookings-list')));
    await pumpUntilGone(tester, find.byType(CircularProgressIndicator));
    await tester.pumpAndSettle();
  }

  /// The patient's real upcoming booking with [code] (what the API returned).
  Future<Booking> upcomingWithCode(String code) async {
    final list = await container.read(upcomingBookingsProvider.future);
    return list.firstWhere((b) => b.code == code);
  }

  Future<Booking> upcomingStartingAt(String startsAt) async {
    final list = await container.read(upcomingBookingsProvider.future);
    return list.firstWhere((b) => b.startsAt == startsAt);
  }

  /// The slot at [startsAt] of the doctor's availability as the app now holds it: what the
  /// profile's picker and Home's "next free" would show. A change to a booking must be visible
  /// there without signing out (MAW-29).
  Future<void> expectSlotAvailable(String doctorId, String startsAt, {required bool free}) async {
    final availability = await container.read(availabilityProvider(doctorId).future);
    final slot = availability.days.expand((d) => d.slots).firstWhere((s) => s.startsAt == startsAt);
    expect(slot.available, free, reason: 'slot $startsAt should be ${free ? 'free' : 'taken'}');
  }

  /// Scrolls the list to the booking's card (a long list builds only what is near the screen,
  /// and the seeded patient has other visits) and checks that it offers both actions.
  Future<void> expectUpcoming(Booking booking) async {
    final cancel = find.byKey(Key('cancel-${booking.id}'));
    final scrollable = find.descendant(
      of: find.byKey(const Key('bookings-list')),
      matching: find.byType(Scrollable),
    );
    await tester.drag(scrollable.first, const Offset(0, 10000));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(cancel, 300, scrollable: scrollable.first, maxScrolls: 100);
    expect(cancel, findsOneWidget);
    expect(find.byKey(Key('reschedule-${booking.id}')), findsOneWidget);
  }

  Future<void> reschedule(Booking booking) async {
    await _waitForSnackBarToGo();
    final button = find.byKey(Key('reschedule-${booking.id}'));
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pumpAndSettle();
    await pumpUntilFound(tester, find.text(_l10n.rescheduleTitle));
    await pumpUntilFound(tester, find.byKey(const Key('doctor-name')));
  }

  /// A floating snackbar sits over the sticky button at the bottom of the screen; a real user
  /// waits for it to go, and so does the journey (its timer only runs while frames are pumped).
  Future<void> _waitForSnackBarToGo() => pumpUntilGone(tester, find.byType(SnackBar));

  /// Taps the sticky button (in reschedule mode: Move to …) and waits for My bookings.
  Future<void> submitReschedule() async {
    await _waitForSnackBarToGo();
    await tester.tap(find.byKey(const Key('book-button')));
    await pumpUntilFound(tester, find.byKey(const Key('bookings-list')));
    await pumpUntilGone(tester, find.byType(CircularProgressIndicator));
    await tester.pumpAndSettle();
  }

  Future<void> cancel(Booking booking) async {
    await _waitForSnackBarToGo();
    final button = find.byKey(Key('cancel-${booking.id}'));
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pumpAndSettle();
    expect(find.text(_l10n.bookingCancelQuestion), findsOneWidget);
    await tester.tap(find.byKey(const Key('cancel-yes')));
    await pumpUntilGone(tester, find.byKey(Key('cancel-${booking.id}')));
    await pumpUntilGone(tester, find.byType(CircularProgressIndicator));
    await tester.pumpAndSettle();
  }

  /// The API now lists the booking as cancelled (Past) and the card has no actions any more. The
  /// list is scrolled, so the Past heading and pills may not be built; the provider is the truth.
  /// The old booking is listed in Past as cancelled *because it was moved* to [toStartsAt], so
  /// the app labels it Rescheduled, not Cancelled.
  Future<void> expectMovedTo(Booking old, String toStartsAt) async {
    final past = await container.read(pastBookingsProvider.future);
    final moved = past.firstWhere((b) => b.id == old.id);
    expect(moved.status, BookingStatus.cancelled);
    expect(moved.wasRescheduled, isTrue);
    expect(moved.rescheduledToStartsAt, toStartsAt);
  }

  Future<void> expectCancelled(Booking booking) async {
    final past = await container.read(pastBookingsProvider.future);
    expect(
      past.where((b) => b.id == booking.id && b.status == BookingStatus.cancelled),
      hasLength(1),
    );
    expect(find.byKey(Key('cancel-${booking.id}')), findsNothing);
  }
}

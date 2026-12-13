import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/reminders/reminder_providers.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mawid/features/booking/data/dio_bookings_repository.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';

import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

const _slot = '2026-12-12T16:30:00+02:00';
const ({String doctorId, String startsAt}) _args = (doctorId: 'd1', startsAt: _slot);

void main() {
  late FakeBookingsRepository bookings;
  late FakeAvailabilityRepository availability;

  Future<ProviderContainer> makeContainer({
    FakeLocalNotifications? notifications,
    FakeAuthRepository? auth,
  }) async {
    final container = ProviderContainer(
      overrides: [
        ...await baseOverrides(auth: auth),
        bookingsRepositoryProvider.overrideWithValue(bookings),
        availabilityRepositoryProvider.overrideWithValue(availability),
        if (notifications != null) localNotificationsProvider.overrideWithValue(notifications),
      ],
    );
    addTearDown(container.dispose);
    return container;
  }

  setUp(() {
    bookings = FakeBookingsRepository();
    availability = FakeAvailabilityRepository();
  });

  group('ConfirmNotifier', () {
    test('books the slot and refreshes the lists', () async {
      final container = await makeContainer();
      final sub = container.listen(confirmProvider(_args), (_, _) {});
      addTearDown(sub.close);

      await container.read(confirmProvider(_args).notifier).confirm();

      final state = container.read(confirmProvider(_args));
      expect(state.booked?.code, 'MW-2100');
      expect(state.booked?.startsAt, _slot);
      expect(state.failure, isNull);
      expect(state.submitting, isFalse);
    });

    test('a second tap while the request is in flight sends nothing new', () async {
      final container = await makeContainer();
      final sub = container.listen(confirmProvider(_args), (_, _) {});
      addTearDown(sub.close);
      bookings.gate = Future<void>.delayed(const Duration(milliseconds: 10));

      final notifier = container.read(confirmProvider(_args).notifier);
      final first = notifier.confirm();
      final second = notifier.confirm();
      await Future.wait([first, second]);

      expect(bookings.createKeys, hasLength(1));
      expect(bookings.bookings, hasLength(1));
    });

    test('a retry after a dropped connection reuses the idempotency key', () async {
      final container = await makeContainer();
      final sub = container.listen(confirmProvider(_args), (_, _) {});
      addTearDown(sub.close);
      final notifier = container.read(confirmProvider(_args).notifier);

      bookings.nextWriteFailure = const AppFailure(code: AppErrorCode.network);
      await notifier.confirm();
      expect(container.read(confirmProvider(_args)).failure?.code, AppErrorCode.network);
      expect(container.read(confirmProvider(_args)).booked, isNull);

      await notifier.confirm();

      expect(bookings.createKeys, hasLength(2));
      expect(bookings.createKeys.first, bookings.createKeys.last);
      expect(bookings.createKeys.first, notifier.idempotencyKey);
      expect(container.read(confirmProvider(_args)).booked, isNotNull);
      expect(container.read(confirmProvider(_args)).failure, isNull);
    });

    test('every confirm screen gets its own key', () async {
      final container = await makeContainer();
      final first = container.listen(confirmProvider(_args), (_, _) {});
      final key = container.read(confirmProvider(_args).notifier).idempotencyKey;
      first.close();
      await Future<void>.delayed(Duration.zero);

      final second = container.listen(confirmProvider(_args), (_, _) {});
      addTearDown(second.close);

      expect(container.read(confirmProvider(_args).notifier).idempotencyKey, isNot(key));
      expect(key, matches(RegExp(r'^[0-9a-f-]{36}$')));
    });

    test('SLOT_TAKEN is reported and the picker is refreshed and cleared', () async {
      final container = await makeContainer();
      final sub = container.listen(confirmProvider(_args), (_, _) {});
      final slots = container.listen(availabilityProvider('d1'), (_, _) {});
      final pick = container.listen(slotSelectionProvider('d1'), (_, _) {});
      addTearDown(() {
        sub.close();
        slots.close();
        pick.close();
      });
      // Needs a signed-in user, like the real screen.
      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
      await container.read(availabilityProvider('d1').future);
      container.read(slotSelectionProvider('d1').notifier).pickSlot('2026-12-12', _slot);
      final callsBefore = availability.calls.length;

      bookings.nextWriteFailure = const AppFailure(code: AppErrorCode.slotTaken);
      await container.read(confirmProvider(_args).notifier).confirm();
      await container.read(availabilityProvider('d1').future);

      expect(container.read(confirmProvider(_args)).failure?.code, AppErrorCode.slotTaken);
      expect(availability.calls.length, greaterThan(callsBefore));
      expect(container.read(slotSelectionProvider('d1')).slot, isNull);
    });

    test('a booking that already succeeded is not sent again', () async {
      final container = await makeContainer();
      final sub = container.listen(confirmProvider(_args), (_, _) {});
      addTearDown(sub.close);
      final notifier = container.read(confirmProvider(_args).notifier);

      await notifier.confirm();
      await notifier.confirm();

      expect(bookings.createKeys, hasLength(1));
    });
  });

  group('availability refresh after booking changes', () {
    /// A signed-in container with two doctors' availability loaded and watched.
    Future<ProviderContainer> loaded() async {
      bookings.bookings.add(makeBooking());
      final container = await makeContainer();
      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
      for (final id in ['d1', 'd2']) {
        final sub = container.listen(availabilityProvider(id), (_, _) {});
        addTearDown(sub.close);
        await container.read(availabilityProvider(id).future);
      }
      availability.calls.clear();
      return container;
    }

    Future<void> settle(ProviderContainer container) async {
      for (final id in ['d1', 'd2']) {
        await container.read(availabilityProvider(id).future);
      }
    }

    test('a successful booking reloads every cached doctor', () async {
      final container = await loaded();
      final sub = container.listen(confirmProvider(_args), (_, _) {});
      addTearDown(sub.close);

      await container.read(confirmProvider(_args).notifier).confirm();
      await settle(container);

      expect(availability.calls, containsAll(['d1', 'd2']));
    });

    test('a successful reschedule reloads the slots', () async {
      final container = await loaded();

      await container
          .read(bookingActionsProvider)
          .reschedule('b1', startsAt: '2026-12-13T17:00:00+02:00');
      await settle(container);

      expect(availability.calls, containsAll(['d1', 'd2']));
    });

    test('a successful cancel reloads the slots', () async {
      final container = await loaded();

      await container.read(bookingActionsProvider).cancel('b1');
      await settle(container);

      expect(availability.calls, containsAll(['d1', 'd2']));
    });

    test('a refused cancel leaves the slots alone', () async {
      final container = await loaded();
      bookings.nextWriteFailure = const AppFailure(code: AppErrorCode.tooLateToCancel);

      await expectLater(
        container.read(bookingActionsProvider).cancel('b1'),
        throwsA(isA<AppFailure>()),
      );
      await settle(container);

      expect(availability.calls, isEmpty);
    });
  });

  group('BookingActions', () {
    test('cancel calls the API and reloads both lists', () async {
      bookings.bookings.add(makeBooking());
      final container = await makeContainer();
      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
      final up = container.listen(upcomingBookingsProvider, (_, _) {});
      final past = container.listen(pastBookingsProvider, (_, _) {});
      addTearDown(() {
        up.close();
        past.close();
      });
      expect(await container.read(upcomingBookingsProvider.future), hasLength(1));

      await container.read(bookingActionsProvider).cancel('b1');

      expect(bookings.cancelled, ['b1']);
      expect(await container.read(upcomingBookingsProvider.future), isEmpty);
      final pastList = await container.read(pastBookingsProvider.future);
      expect(pastList.single.status, BookingStatus.cancelled);
    });

    test('a refused cancel throws the typed failure and leaves the lists alone', () async {
      bookings.bookings.add(makeBooking());
      final container = await makeContainer();
      bookings.nextWriteFailure = const AppFailure(code: AppErrorCode.tooLateToCancel);

      await expectLater(
        container.read(bookingActionsProvider).cancel('b1'),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.tooLateToCancel)),
      );
      expect(bookings.cancelled, isEmpty);
    });

    test('reschedule returns the new booking and moves it between lists', () async {
      bookings.bookings.add(makeBooking());
      final container = await makeContainer();
      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
      final up = container.listen(upcomingBookingsProvider, (_, _) {});
      addTearDown(up.close);
      await container.read(upcomingBookingsProvider.future);

      final moved = await container
          .read(bookingActionsProvider)
          .reschedule('b1', startsAt: '2026-12-13T17:00:00+02:00');

      expect(moved.startsAt, '2026-12-13T17:00:00+02:00');
      expect(bookings.rescheduled.single, (id: 'b1', startsAt: '2026-12-13T17:00:00+02:00'));
      final upcoming = await container.read(upcomingBookingsProvider.future);
      expect(upcoming.single.startsAt, '2026-12-13T17:00:00+02:00');
    });
  });

  group('reminderSyncProvider', () {
    test('re-syncs on start and after every change, and clears on sign-out', () async {
      bookings.bookings.add(makeBooking());
      final notifications = FakeLocalNotifications();
      final auth = FakeAuthRepository();
      final container = await makeContainer(notifications: notifications, auth: auth);
      container.listen(reminderSyncProvider, (_, _) {});
      final authSub = container.listen(authNotifierProvider, (_, _) {});
      addTearDown(authSub.close);
      await container.read(authNotifierProvider.future);

      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
      await container.read(upcomingBookingsProvider.future);
      await Future<void>.delayed(Duration.zero);
      expect(notifications.scheduled, hasLength(2));

      await container.read(bookingActionsProvider).cancel('b1');
      await container.read(upcomingBookingsProvider.future);
      await Future<void>.delayed(Duration.zero);
      expect(notifications.scheduled, isEmpty);

      bookings.bookings.add(makeBooking(id: 'b3'));
      container.invalidate(upcomingBookingsProvider);
      await container.read(upcomingBookingsProvider.future);
      await Future<void>.delayed(Duration.zero);
      expect(notifications.scheduled, hasLength(2));

      await container.read(authNotifierProvider.notifier).signOut();
      await Future<void>.delayed(Duration.zero);
      expect(notifications.scheduled, isEmpty);
    });

    test('does nothing where reminders are unsupported (web)', () async {
      bookings.bookings.add(makeBooking());
      final notifications = FakeLocalNotifications(isSupported: false);
      final container = await makeContainer(notifications: notifications);
      container.listen(reminderSyncProvider, (_, _) {});
      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
      await Future<void>.delayed(Duration.zero);

      expect(notifications.scheduleCalls, isEmpty);
    });

    test('a doctor account gets no reminders', () async {
      bookings.bookings.add(makeBooking());
      final notifications = FakeLocalNotifications();
      final auth = FakeAuthRepository()..loginResult = makeSession(role: UserRole.doctor);
      final container = await makeContainer(notifications: notifications, auth: auth);
      container.listen(reminderSyncProvider, (_, _) {});
      await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
      await Future<void>.delayed(Duration.zero);

      expect(notifications.scheduleCalls, isEmpty);
    });
  });
}

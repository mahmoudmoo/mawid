import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/reminders/local_notifications.dart';
import 'package:mawid/core/reminders/reminder_providers.dart';
import 'package:mawid/core/storage/secure_store.dart';
import 'package:mawid/features/auth/data/dio_auth_repository.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/notifications/data/dio_notifications_repository.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';
import 'package:mawid/features/notifications/domain/notifications_repository.dart';
import 'package:mawid/features/notifications/presentation/notification_providers.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../helpers/fakes.dart';

final _now = DateTime.utc(2026, 12, 10, 10);

void main() {
  late FakeNotificationsRepository repository;
  late FakeLocalNotifications device;
  late SharedPreferences prefs;

  Future<ProviderContainer> makeContainer({
    bool signedIn = true,
    bool polling = true,
    NotificationsRepository? override,
  }) async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    final auth = FakeAuthRepository();
    final store = MemorySecureStore();
    if (signedIn) {
      store.values[refreshTokenKey] = 'stored-refresh';
      auth.refreshResult = makeSession();
    }
    final container = ProviderContainer(
      overrides: [
        notificationsRepositoryProvider.overrideWithValue(override ?? repository),
        localNotificationsProvider.overrideWithValue(device),
        sharedPreferencesProvider.overrideWithValue(prefs),
        authRepositoryProvider.overrideWithValue(auth),
        secureStoreProvider.overrideWithValue(store),
        notificationPollingEnabledProvider.overrideWithValue(polling),
      ],
    );
    addTearDown(container.dispose);
    // Restore the session, as the app does at launch.
    container.listen(authNotifierProvider, (_, _) {});
    await container.read(authNotifierProvider.future);
    return container;
  }

  setUp(() {
    repository = FakeNotificationsRepository(
      items: [
        makeNotification(),
        makeNotification(id: 'n2', kind: NotificationKind.cancelledByClinic),
        makeNotification(id: 'n3', readAt: DateTime.utc(2026, 12, 9)),
      ],
    );
    device = FakeLocalNotifications();
  });

  group('unread count', () {
    test('loads the count of unread items and refreshes it', () async {
      final container = await makeContainer();
      container.listen(unreadCountProvider, (_, _) {});

      expect(await container.read(unreadCountProvider.future), 2);

      repository.items.add(makeNotification(id: 'n4'));
      await container.read(unreadCountProvider.notifier).refresh();
      expect(container.read(unreadCountProvider).value, 3);
    });

    test('a failed refresh keeps the old number', () async {
      final failing = _FailingCount(repository);
      final container = await makeContainer(override: failing);
      container.listen(unreadCountProvider, (_, _) {});
      expect(await container.read(unreadCountProvider.future), 2);

      failing.fail = true;
      await container.read(unreadCountProvider.notifier).refresh();

      expect(container.read(unreadCountProvider).value, 2);
    });
  });

  group('notifications list', () {
    test('loads the first page and then more', () async {
      repository = FakeNotificationsRepository(
        items: [for (var i = 0; i < 5; i++) makeNotification(id: 'n$i')],
        pageSize: 2,
      );
      final container = await makeContainer();
      container.listen(notificationsControllerProvider, (_, _) {});

      final first = await container.read(notificationsControllerProvider.future);
      expect(first.items, hasLength(2));
      expect(first.hasMore, isTrue);

      final controller = container.read(notificationsControllerProvider.notifier);
      await controller.loadMore();
      await controller.loadMore();
      final all = container.read(notificationsControllerProvider).requireValue;
      expect(all.items.map((n) => n.id), ['n0', 'n1', 'n2', 'n3', 'n4']);
      expect(all.hasMore, isFalse);

      await controller.loadMore(); // nothing left: no request
      expect(repository.listCalls, 3);
    });

    test('loadMore keeps the list when the next page fails', () async {
      repository = FakeNotificationsRepository(
        items: [for (var i = 0; i < 3; i++) makeNotification(id: 'n$i')],
        pageSize: 2,
      );
      final container = await makeContainer();
      container.listen(notificationsControllerProvider, (_, _) {});
      await container.read(notificationsControllerProvider.future);

      repository.listFailure = const AppFailure(code: AppErrorCode.network);
      await container.read(notificationsControllerProvider.notifier).loadMore();

      expect(container.read(notificationsControllerProvider).requireValue.items, hasLength(2));
    });

    test('markRead updates the list at once and tells the server', () async {
      final container = await makeContainer();
      container
        ..listen(notificationsControllerProvider, (_, _) {})
        ..listen(unreadCountProvider, (_, _) {});
      final page = await container.read(notificationsControllerProvider.future);
      await container.read(unreadCountProvider.future);

      await container
          .read(notificationsControllerProvider.notifier)
          .markRead(page.items.first, now: _now);

      expect(repository.markedRead, ['n1']);
      expect(
        container.read(notificationsControllerProvider).requireValue.items.first.isRead,
        isTrue,
      );
      await pumpEventQueue();
      expect(container.read(unreadCountProvider).value, 1);
    });

    test('markRead of a read one does nothing', () async {
      final container = await makeContainer();
      container.listen(notificationsControllerProvider, (_, _) {});
      final page = await container.read(notificationsControllerProvider.future);

      await container
          .read(notificationsControllerProvider.notifier)
          .markRead(page.items.last, now: _now);

      expect(repository.markedRead, isEmpty);
    });

    test('a failed markRead restores the item and rethrows', () async {
      final container = await makeContainer();
      container.listen(notificationsControllerProvider, (_, _) {});
      final page = await container.read(notificationsControllerProvider.future);
      repository.markFailure = const AppFailure(code: AppErrorCode.network);

      await expectLater(
        container
            .read(notificationsControllerProvider.notifier)
            .markRead(page.items.first, now: _now),
        throwsA(isA<AppFailure>()),
      );

      expect(
        container.read(notificationsControllerProvider).requireValue.items.first.isRead,
        isFalse,
      );
    });

    test('markAllRead marks everything, and restores on failure', () async {
      final container = await makeContainer();
      container.listen(notificationsControllerProvider, (_, _) {});
      await container.read(notificationsControllerProvider.future);
      final controller = container.read(notificationsControllerProvider.notifier);

      repository.markFailure = const AppFailure(code: AppErrorCode.network);
      await expectLater(controller.markAllRead(now: _now), throwsA(isA<AppFailure>()));
      expect(
        container.read(notificationsControllerProvider).requireValue.items.where((n) => !n.isRead),
        hasLength(2),
      );

      repository.markFailure = null;
      await controller.markAllRead(now: _now);
      expect(
        container.read(notificationsControllerProvider).requireValue.items.every((n) => n.isRead),
        isTrue,
      );
      expect(repository.markAllCalls, 1);
    });
  });

  group('NotificationAnnouncer', () {
    NotificationAnnouncer announcer({LocalNotifications? local}) =>
        NotificationAnnouncer(preferences: prefs, notifications: local ?? device, userId: 'u-1');

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      prefs = await SharedPreferences.getInstance();
    });

    test('shows each unread one once, in the language of the app', () async {
      await announcer().announce(repository.items, AppLocalizationsAr());

      expect(device.shown.map((s) => s.payload), ['notification|n1', 'notification|n2']);
      expect(device.shown.first.title, 'موعدك محتاج وقت جديد');

      await announcer().announce(repository.items, AppLocalizationsEn());
      expect(device.shown, hasLength(2), reason: 'already announced');

      repository.items.add(makeNotification(id: 'n9'));
      await announcer().announce(repository.items, AppLocalizationsEn());
      expect(device.shown.last.payload, 'notification|n9');
      expect(device.shown.last.title, 'Your visit needs a new time');
    });

    test('shows at most three per return and remembers the rest', () async {
      final many = [for (var i = 0; i < 5; i++) makeNotification(id: 'm$i')];

      await announcer().announce(many, AppLocalizationsEn());
      await announcer().announce(many, AppLocalizationsEn());

      expect(device.shown, hasLength(maxAnnouncedPerResume));
    });

    test('shows nothing where device notifications are unsupported, but still remembers', () async {
      final web = FakeLocalNotifications(isSupported: false);

      await announcer(local: web).announce(repository.items, AppLocalizationsEn());

      expect(web.shown, isEmpty);
      expect(prefs.getStringList(announcedPreferenceKey('u-1')), ['n1', 'n2']);
    });

    test('keeps one list per user', () async {
      await announcer().announce(repository.items, AppLocalizationsEn());
      await NotificationAnnouncer(
        preferences: prefs,
        notifications: device,
        userId: 'u-2',
      ).announce(repository.items, AppLocalizationsEn());

      expect(device.shown, hasLength(4));
    });
  });

  group('NotificationWatcher', () {
    final watcherProvider = Provider<NotificationWatcher>((ref) {
      final watcher = NotificationWatcher(ref, userId: 'u-1', poll: true)..start();
      ref.onDispose(watcher.dispose);
      return watcher;
    });

    testWidgets('polls the unread count every 60 seconds and stops when paused', (tester) async {
      final container = await makeContainer();
      container.listen(unreadCountProvider, (_, _) {});
      await container.read(unreadCountProvider.future);
      container.read(watcherProvider);
      final base = repository.countCalls;

      await tester.pump(notificationPollInterval);
      expect(repository.countCalls, base + 1);

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump(notificationPollInterval * 3);
      expect(repository.countCalls, base + 1, reason: 'no polling in the background');

      container.dispose();
    });

    testWidgets('on resume it reloads, announces what is new and polls again', (tester) async {
      final container = await makeContainer();
      container
        ..listen(unreadCountProvider, (_, _) {})
        ..listen(notificationsControllerProvider, (_, _) {});
      await container.read(unreadCountProvider.future);
      container.read(watcherProvider);

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      repository.items.insert(0, makeNotification(id: 'n7'));
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pump();

      expect(device.shown.map((s) => s.payload), contains('notification|n7'));
      expect(await tester.runAsync(() => container.read(unreadCountProvider.future)), 3);

      final before = repository.countCalls;
      await tester.pump(notificationPollInterval);
      expect(repository.countCalls, greaterThan(before));

      container.dispose();
    });

    testWidgets('a failing resume is swallowed', (tester) async {
      final container = await makeContainer();
      container.read(watcherProvider);
      repository.listFailure = const AppFailure(code: AppErrorCode.network);

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));

      expect(device.shown, isEmpty);
      container.dispose();
    });

    testWidgets('does not poll when polling is off', (tester) async {
      final container = await makeContainer(polling: false);
      final quiet = Provider<NotificationWatcher>((ref) {
        final watcher = NotificationWatcher(ref, userId: 'u-1', poll: false)..start();
        ref.onDispose(watcher.dispose);
        return watcher;
      });
      container.read(quiet);
      final base = repository.countCalls;

      await tester.pump(notificationPollInterval * 2);

      expect(repository.countCalls, base);
      container.dispose();
    });
  });
}

class _FailingCount extends FakeNotificationsRepository {
  _FailingCount(FakeNotificationsRepository source) : super(items: source.items);

  bool fail = false;

  @override
  Future<int> unreadCount() async {
    if (fail) throw const AppFailure(code: AppErrorCode.network);
    return super.unreadCount();
  }
}

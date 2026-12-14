import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/core/reminders/local_notifications.dart';
import 'package:mawid/core/reminders/reminder_providers.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/notifications/data/dio_notifications_repository.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// How often the unread count is re-read while the app is on screen. There is no server push
/// (Standards §9), so this is how a change by the clinic reaches an open app.
const Duration notificationPollInterval = Duration(seconds: 60);

/// At most this many device notifications per return to the app, so a long absence is one burst
/// of three and not a wall of them.
const int maxAnnouncedPerResume = 3;

/// `shared_preferences` key (per user) of the notification ids already shown on the device.
String announcedPreferenceKey(String userId) => 'notifications.announced.$userId';

/// Whether the 60-second poll runs. Off in widget tests, where a periodic timer would outlive
/// the test; the poll has its own tests.
final notificationPollingEnabledProvider = Provider<bool>((ref) => true);

final _userIdProvider = Provider<String?>(
  (ref) => ref.watch(authNotifierProvider.select((a) => a.valueOrNull?.user.id)),
);

/// Like the booking providers: signing out re-runs these while a screen is still leaving, and an
/// unauthenticated request then is pointless; a future that never completes keeps the screen
/// loading until the router replaces it.
Future<T> _whenSignedIn<T>(Ref ref, Future<T> Function() request) {
  if (ref.watch(_userIdProvider) == null) return Completer<T>().future;
  return request();
}

/// The number on the bell. Read once when the bell first shows; kept fresh by
/// [notificationSyncProvider] and after every read-mark.
class UnreadCountNotifier extends AsyncNotifier<int> {
  @override
  Future<int> build() =>
      _whenSignedIn(ref, () => ref.watch(notificationsRepositoryProvider).unreadCount());

  /// Re-reads the count without flashing a loading state; a failed poll keeps the old number.
  Future<void> refresh() async {
    try {
      final count = await ref.read(notificationsRepositoryProvider).unreadCount();
      state = AsyncData(count);
    } on Object {
      // Keep what is shown; the next poll tries again.
    }
  }
}

final unreadCountProvider = AsyncNotifierProvider<UnreadCountNotifier, int>(
  UnreadCountNotifier.new,
);

/// The notifications screen's list: first page, then more on demand.
class NotificationsController extends AsyncNotifier<NotificationPage> {
  @override
  Future<NotificationPage> build() =>
      _whenSignedIn(ref, () => ref.watch(notificationsRepositoryProvider).list());

  Future<void> loadMore() async {
    final current = state.valueOrNull;
    final cursor = current?.nextCursor;
    if (current == null || cursor == null) return;
    final next = await AsyncValue.guard(
      () => ref.read(notificationsRepositoryProvider).list(cursor: cursor),
    );
    final page = next.valueOrNull;
    if (page == null) return;
    state = AsyncData(
      NotificationPage(items: [...current.items, ...page.items], nextCursor: page.nextCursor),
    );
  }

  /// Marks one read: the list updates at once, then the server is told. A failure restores the
  /// list and rethrows, so the screen can say so.
  Future<void> markRead(AppNotification notification, {required DateTime now}) async {
    final current = state.valueOrNull;
    if (current == null || notification.isRead) return;
    state = AsyncData(_with(current, (n) => n.id == notification.id ? n.markedRead(now) : n));
    try {
      await ref.read(notificationsRepositoryProvider).markRead(notification.id);
    } on Object {
      state = AsyncData(current);
      rethrow;
    } finally {
      unawaited(ref.read(unreadCountProvider.notifier).refresh());
    }
  }

  Future<void> markAllRead({required DateTime now}) async {
    final current = state.valueOrNull;
    if (current == null) return;
    state = AsyncData(_with(current, (n) => n.markedRead(now)));
    try {
      await ref.read(notificationsRepositoryProvider).markAllRead();
    } on Object {
      state = AsyncData(current);
      rethrow;
    } finally {
      unawaited(ref.read(unreadCountProvider.notifier).refresh());
    }
  }

  NotificationPage _with(NotificationPage page, AppNotification Function(AppNotification) change) =>
      NotificationPage(items: page.items.map(change).toList(), nextCursor: page.nextCursor);
}

final notificationsControllerProvider =
    AsyncNotifierProvider<NotificationsController, NotificationPage>(NotificationsController.new);

/// Shows a device notification for each unread in-app notification it has not shown before.
///
/// Why remember ids: the app is opened many times while one notification stays unread, and each
/// opening must not buzz again. The ids are kept per user on the device.
class NotificationAnnouncer {
  NotificationAnnouncer({
    required this.preferences,
    required this.notifications,
    required this.userId,
  });

  final SharedPreferences preferences;
  final LocalNotifications notifications;
  final String userId;

  Future<void> announce(Iterable<AppNotification> latest, AppLocalizations l10n) async {
    final seen = (preferences.getStringList(announcedPreferenceKey(userId)) ?? const []).toSet();
    final fresh = [
      for (final n in latest)
        if (!n.isRead && !seen.contains(n.id)) n,
    ];
    if (fresh.isEmpty) return;
    if (notifications.isSupported) {
      for (final n in fresh.take(maxAnnouncedPerResume)) {
        await notifications.show(
          ImmediateNotification(
            id: _idOf(n.id),
            title: n.title(l10n.localeName),
            body: n.body(l10n.localeName),
            payload: 'notification|${n.id}',
          ),
        );
      }
    }
    // Everything fresh is remembered, shown or not: the rest were summarized by the burst.
    final all = [...fresh.map((n) => n.id), ...seen].take(100).toList();
    await preferences.setStringList(announcedPreferenceKey(userId), all);
  }

  /// A stable 31-bit id (FNV-1a); device notification ids are 32-bit ints.
  static int _idOf(String id) {
    var hash = 0x811c9dc5;
    for (final unit in 'notification|$id'.codeUnits) {
      hash = ((hash ^ unit) * 0x01000193) & 0x7fffffff;
    }
    return hash;
  }
}

/// Keeps the bell's count fresh: polls every [notificationPollInterval] while the app is on
/// screen, and when the app comes back to the foreground re-reads everything and shows a device
/// notification for unread items it has not shown yet.
class NotificationWatcher with WidgetsBindingObserver {
  NotificationWatcher(this._ref, {required this.userId, required this.poll});

  final Ref _ref;
  final String userId;
  final bool poll;
  Timer? _timer;
  bool _disposed = false;

  void start() {
    WidgetsBinding.instance.addObserver(this);
    _startTimer();
  }

  void dispose() {
    _disposed = true;
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
  }

  void _startTimer() {
    if (!poll) return;
    _timer?.cancel();
    _timer = Timer.periodic(notificationPollInterval, (_) => tick());
  }

  /// One poll: only the count, which is cheap.
  Future<void> tick() async {
    if (!_disposed) await _ref.read(unreadCountProvider.notifier).refresh();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    switch (state) {
      case AppLifecycleState.resumed:
        _startTimer();
        unawaited(onResume());
      case AppLifecycleState.inactive:
      case AppLifecycleState.paused:
      case AppLifecycleState.hidden:
      case AppLifecycleState.detached:
        _timer?.cancel();
    }
  }

  /// Back on screen: refresh the count and the list, and announce what is new.
  Future<void> onResume() async {
    try {
      final page = await _ref.read(notificationsRepositoryProvider).list();
      if (_disposed) return;
      _ref
        ..invalidate(notificationsControllerProvider)
        ..invalidate(unreadCountProvider)
        // A booking flagged or cancelled by the clinic shows in My bookings.
        ..invalidate(upcomingBookingsProvider)
        ..invalidate(pastBookingsProvider);
      final l10n = lookupAppLocalizations(_ref.read(localeControllerProvider));
      await NotificationAnnouncer(
        preferences: _ref.read(sharedPreferencesProvider),
        notifications: _ref.read(localNotificationsProvider),
        userId: userId,
      ).announce(page.items, l10n);
    } on Object {
      // Best effort: the next resume or poll tries again; never an error on a screen.
    }
  }
}

/// Runs the [NotificationWatcher] while a patient is signed in; watched by the app root.
final notificationSyncProvider = Provider<void>((ref) {
  // Selected, not the whole session: a token refresh must not restart the watcher.
  final userId = ref.watch(authNotifierProvider.select((a) => a.valueOrNull?.user.id));
  final role = ref.watch(authNotifierProvider.select((a) => a.valueOrNull?.role));
  if (userId == null || role != UserRole.patient) return;
  final watcher = NotificationWatcher(
    ref,
    userId: userId,
    poll: ref.watch(notificationPollingEnabledProvider),
  )..start();
  ref.onDispose(watcher.dispose);
});

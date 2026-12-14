import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';
import 'package:mawid/features/notifications/presentation/notification_providers.dart';

import '../support/pump_until.dart';

/// Page object for the Home bell and the notifications screen.
class NotificationsRobot {
  NotificationsRobot(this.tester, this.container);

  final WidgetTester tester;
  final ProviderContainer container;

  /// The unread count the app holds right now.
  Future<int> unreadCount() => container.read(unreadCountProvider.future);

  /// What the app does when it comes back to the foreground: re-reads the count and the list.
  /// There is no server push, so this (or the 60-second poll) is how a change reaches the app.
  Future<void> returnToApp() async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
  }

  /// Waits until the bell's badge reads [count] on Home.
  Future<void> expectBadge(int count) async {
    final badge = find.descendant(
      of: find.byKey(const Key('notifications-badge')),
      matching: find.text('$count'),
    );
    await pumpUntilFound(tester, badge);
    expect(badge, findsOneWidget);
  }

  Future<void> openBell() async {
    await tester.tap(find.byKey(const Key('notifications-bell')));
    await tester.pumpAndSettle();
    await pumpUntilFound(tester, find.byKey(const Key('notifications-list')));
    await pumpUntilGone(tester, find.byType(CircularProgressIndicator));
  }

  /// The newest notification the API holds for the signed-in patient.
  Future<AppNotification> newest() async {
    container.invalidate(notificationsControllerProvider);
    final page = await container.read(notificationsControllerProvider.future);
    return page.items.first;
  }

  /// Taps the notification card and waits for My bookings.
  Future<void> open(AppNotification notification) async {
    final card = find.byKey(Key('notification-${notification.id}'));
    await pumpUntilFound(tester, card);
    await tester.tap(card);
    await pumpUntilFound(tester, find.byKey(const Key('bookings-list')));
    await pumpUntilGone(tester, find.byType(CircularProgressIndicator));
    await tester.pumpAndSettle();
  }
}

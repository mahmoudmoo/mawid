import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/notifications/presentation/notification_providers.dart';

/// The bell on Home: opens the notifications screen, with the unread count as a badge. While the
/// count is loading, or if it failed, the bell shows without a badge: it must never block Home.
class NotificationBell extends ConsumerWidget {
  const NotificationBell({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final count = ref.watch(unreadCountProvider).valueOrNull ?? 0;
    return Semantics(
      container: true,
      label: count > 0 ? l10n.notificationsBellUnread(count) : l10n.notificationsBell,
      button: true,
      excludeSemantics: true,
      onTap: () => context.push(AppRoutes.patientNotifications),
      child: IconButton(
        key: const Key('notifications-bell'),
        onPressed: () => context.push(AppRoutes.patientNotifications),
        icon: Badge(
          key: const Key('notifications-badge'),
          isLabelVisible: count > 0,
          label: Text(count > 99 ? '99+' : '$count'),
          child: const Icon(Icons.notifications_outlined),
        ),
      ),
    );
  }
}

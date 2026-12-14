import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/failure_view.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';
import 'package:mawid/features/notifications/presentation/notification_providers.dart';

const _warning = Color(0xFFB45309);
const _danger = Color(0xFFB91C1C);

/// What the clinic changed about the patient's visits. Tapping one marks it read and opens My
/// bookings, where a visit that needs a new time shows its Reschedule button.
class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final state = ref.watch(notificationsControllerProvider);
    final hasUnread = state.valueOrNull?.items.any((n) => !n.isRead) ?? false;

    final body = state.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error:
          (error, _) => FailureView(
            error: error,
            onRetry: () => ref.invalidate(notificationsControllerProvider),
          ),
      data:
          (page) => RefreshIndicator(
            onRefresh: () async {
              ref
                ..invalidate(unreadCountProvider)
                ..invalidate(notificationsControllerProvider);
              try {
                await ref.read(notificationsControllerProvider.future);
              } on Object {
                // The error state shows the failure; the spinner just ends.
              }
            },
            child: page.items.isEmpty ? const _Empty() : _List(page: page),
          ),
    );

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.notificationsTitle),
        actions: [
          if (hasUnread)
            TextButton(
              key: const Key('notifications-mark-all'),
              onPressed: () => _markAll(context, ref),
              child: Text(l10n.notificationsMarkAll),
            ),
          const SizedBox(width: 8),
        ],
      ),
      body: body,
    );
  }

  Future<void> _markAll(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    final message = context.l10n.notificationsMarkFailed;
    try {
      await ref
          .read(notificationsControllerProvider.notifier)
          .markAllRead(now: ref.read(clockProvider)());
    } on Object {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(message)));
    }
  }
}

class _Empty extends StatelessWidget {
  const _Empty();

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    return ListView(
      key: const Key('notifications-empty'),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsetsDirectional.all(32),
      children: [
        const SizedBox(height: 48),
        Icon(
          Icons.notifications_none,
          size: 48,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
        const SizedBox(height: 12),
        Text(
          l10n.notificationsEmptyTitle,
          textAlign: TextAlign.center,
          style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 6),
        Text(l10n.notificationsEmptyBody, textAlign: TextAlign.center),
      ],
    );
  }
}

class _List extends ConsumerWidget {
  const _List({required this.page});

  final NotificationPage page;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return ListView(
      key: const Key('notifications-list'),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsetsDirectional.fromSTEB(20, 8, 20, 24),
      children: [
        for (final notification in page.items)
          _Card(key: ValueKey(notification.id), notification: notification),
        if (page.hasMore)
          Center(
            child: TextButton(
              key: const Key('notifications-load-more'),
              onPressed: () => ref.read(notificationsControllerProvider.notifier).loadMore(),
              child: Text(context.l10n.notificationsLoadMore),
            ),
          ),
      ],
    );
  }
}

class _Card extends ConsumerWidget {
  const _Card({required this.notification, super.key});

  final AppNotification notification;

  Future<void> _open(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    final router = GoRouter.of(context);
    final message = context.l10n.notificationsMarkFailed;
    // Open the bookings first: marking read is bookkeeping, and a failure of it must not keep
    // the patient from acting on the notification.
    refreshBookings(ref.invalidate);
    router.go(AppRoutes.patientBookings);
    try {
      await ref
          .read(notificationsControllerProvider.notifier)
          .markRead(notification, now: ref.read(clockProvider)());
    } on Object {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(message)));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final languageCode = Localizations.localeOf(context).languageCode;
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final cancelled = notification.kind == NotificationKind.cancelledByClinic;
    final accent = cancelled ? _danger : _warning;
    final unread = !notification.isRead;
    return Container(
      margin: const EdgeInsetsDirectional.only(bottom: 12),
      decoration: BoxDecoration(
        color: unread ? scheme.primaryContainer.withValues(alpha: 0.25) : Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: InkWell(
        key: Key('notification-${notification.id}'),
        borderRadius: BorderRadius.circular(20),
        onTap: () => _open(context, ref),
        child: Padding(
          padding: const EdgeInsetsDirectional.all(16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                cancelled ? Icons.event_busy_outlined : Icons.event_repeat_outlined,
                color: accent,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      notification.title(languageCode),
                      style: textTheme.titleSmall?.copyWith(
                        fontWeight: unread ? FontWeight.w800 : FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(notification.body(languageCode), style: textTheme.bodyMedium),
                    const SizedBox(height: 8),
                    Text(
                      cancelled ? l10n.notificationsViewBookings : l10n.bookingReschedule,
                      style: textTheme.labelLarge?.copyWith(
                        color: scheme.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
              if (unread)
                Semantics(
                  label: l10n.notificationsUnreadMark,
                  child: Container(
                    key: Key('unread-${notification.id}'),
                    margin: const EdgeInsetsDirectional.only(start: 8, top: 4),
                    width: 10,
                    height: 10,
                    decoration: BoxDecoration(color: scheme.primary, shape: BoxShape.circle),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

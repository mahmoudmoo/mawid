import 'package:mawid/features/notifications/domain/app_notification.dart';

/// The patient's in-app notifications. Every failure is an `AppFailure`.
abstract interface class NotificationsRepository {
  Future<NotificationPage> list({String? cursor});

  Future<int> unreadCount();

  Future<void> markRead(String id);

  Future<void> markAllRead();
}

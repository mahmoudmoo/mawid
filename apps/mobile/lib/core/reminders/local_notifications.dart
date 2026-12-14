import 'package:flutter/foundation.dart';

/// A notification to show at [when].
@immutable
class ScheduledReminder {
  const ScheduledReminder({
    required this.id,
    required this.when,
    required this.title,
    required this.body,
    required this.payload,
  });

  final int id;
  final DateTime when;
  final String title;
  final String body;

  /// Opaque to the platform; the scheduler stores what it needs to tell whether the reminder
  /// already pending still matches the booking.
  final String payload;
}

/// A notification that is scheduled but has not fired yet.
@immutable
class PendingReminder {
  const PendingReminder({required this.id, required this.payload});

  final int id;
  final String? payload;
}

/// A notification to show right now (a clinic-side change found while the app was away).
@immutable
class ImmediateNotification {
  const ImmediateNotification({
    required this.id,
    required this.title,
    required this.body,
    required this.payload,
  });

  final int id;
  final String title;
  final String body;
  final String payload;
}

/// The device's local-notification facility, behind a seam so the reminder logic is testable
/// without a plugin and the web build can run with a no-op.
abstract interface class LocalNotifications {
  /// `false` where scheduled notifications cannot work (Flutter web).
  bool get isSupported;

  /// Asks for the notification permission (Android 13+); `true` when granted.
  Future<bool> requestPermission();

  Future<List<PendingReminder>> pending();

  Future<void> schedule(ScheduledReminder reminder);

  Future<void> cancel(int id);

  /// Shows [notification] immediately.
  Future<void> show(ImmediateNotification notification);
}

/// Used on Flutter web, where the browser cannot schedule notifications while the page is closed.
/// Reminders are a mobile-app feature; the web build simply does not offer them.
class NoopLocalNotifications implements LocalNotifications {
  const NoopLocalNotifications();

  @override
  bool get isSupported => false;

  @override
  Future<bool> requestPermission() async => false;

  @override
  Future<List<PendingReminder>> pending() async => const [];

  @override
  Future<void> schedule(ScheduledReminder reminder) async {}

  @override
  Future<void> cancel(int id) async {}

  @override
  Future<void> show(ImmediateNotification notification) async {}
}

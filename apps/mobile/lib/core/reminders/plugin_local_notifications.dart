import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:mawid/core/reminders/local_notifications.dart';
import 'package:timezone/data/latest.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

const _channelId = 'booking_reminders';
const _updatesChannelId = 'clinic_updates';

/// [LocalNotifications] over `flutter_local_notifications` (Android). Not covered by unit tests:
/// it only forwards to the plugin, which needs a device; the logic is in `ReminderScheduler`.
class PluginLocalNotifications implements LocalNotifications {
  PluginLocalNotifications([FlutterLocalNotificationsPlugin? plugin])
    : _plugin = plugin ?? FlutterLocalNotificationsPlugin();

  final FlutterLocalNotificationsPlugin _plugin;
  Future<void>? _ready;

  @override
  bool get isSupported => !kIsWeb;

  Future<void> _init() =>
      _ready ??= () async {
        // Reminders are absolute instants (UTC), so no device time-zone lookup is needed.
        tz_data.initializeTimeZones();
        await _plugin.initialize(
          const InitializationSettings(
            android: AndroidInitializationSettings('@mipmap/ic_launcher'),
          ),
        );
      }();

  @override
  Future<bool> requestPermission() async {
    await _init();
    final android =
        _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    return await android?.requestNotificationsPermission() ?? false;
  }

  @override
  Future<List<PendingReminder>> pending() async {
    await _init();
    final requests = await _plugin.pendingNotificationRequests();
    return [for (final r in requests) PendingReminder(id: r.id, payload: r.payload)];
  }

  @override
  Future<void> schedule(ScheduledReminder reminder) async {
    await _init();
    await _plugin.zonedSchedule(
      reminder.id,
      reminder.title,
      reminder.body,
      tz.TZDateTime.from(reminder.when, tz.UTC),
      const NotificationDetails(
        android: AndroidNotificationDetails(
          _channelId,
          'Booking reminders',
          channelDescription: 'Reminders before your appointments',
          importance: Importance.high,
          priority: Priority.high,
        ),
      ),
      // Inexact: an exact alarm needs a special permission, and a reminder a few minutes late
      // is fine for a visit hours away.
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      payload: reminder.payload,
    );
  }

  @override
  Future<void> cancel(int id) async {
    await _init();
    await _plugin.cancel(id);
  }

  @override
  Future<void> show(ImmediateNotification notification) async {
    await _init();
    await _plugin.show(
      notification.id,
      notification.title,
      notification.body,
      const NotificationDetails(
        android: AndroidNotificationDetails(
          _updatesChannelId,
          'Clinic updates',
          channelDescription: 'When the clinic changes or cancels one of your visits',
          importance: Importance.high,
          priority: Priority.high,
        ),
      ),
      payload: notification.payload,
    );
  }
}

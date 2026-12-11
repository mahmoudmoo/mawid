import 'dart:async';

import 'package:intl/date_symbol_data_local.dart';
import 'package:mawid/core/reminders/local_notifications.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

/// How long before a visit each reminder fires.
const List<Duration> reminderLeads = [Duration(hours: 24), Duration(hours: 2)];

/// Keeps the device's local reminders equal to the patient's upcoming bookings: one 24 hours
/// and one 2 hours before each. There is no server push (Standards §9); the app re-syncs on
/// start and after every booking change.
class ReminderScheduler {
  ReminderScheduler(this._notifications);

  final LocalNotifications _notifications;

  // Syncs run one after another: two overlapping diffs could each schedule what the other is
  // about to cancel.
  Future<void> _queue = Future.value();

  bool get isSupported => _notifications.isSupported;

  Future<bool> requestPermission() => _notifications.requestPermission();

  /// Makes the pending reminders exactly those of [upcoming], written in [l10n]'s language.
  /// Only confirmed bookings whose reminder time is still ahead of [now] get one.
  Future<void> sync(
    List<Booking> upcoming, {
    required AppLocalizations l10n,
    required DateTime now,
  }) => _enqueue(() async {
    // The reminder text formats dates; this can run before the first frame has loaded the
    // locale data the widgets rely on.
    await initializeDateFormatting(l10n.localeName);
    final wanted = <int, ScheduledReminder>{
      for (final booking in upcoming)
        if (booking.status == BookingStatus.confirmed)
          for (final lead in reminderLeads)
            if (booking.startInstant.subtract(lead).isAfter(now))
              reminderId(booking.id, lead): _reminder(booking, lead, l10n),
    };
    final pending = {for (final p in await _notifications.pending()) p.id: p.payload};

    for (final id in pending.keys) {
      if (!wanted.containsKey(id)) await _notifications.cancel(id);
    }
    for (final entry in wanted.entries) {
      // Same id and payload: already scheduled as wanted. A moved booking or another
      // language changes the payload, so it is scheduled again (same id replaces it).
      if (pending[entry.key] != entry.value.payload) {
        await _notifications.schedule(entry.value);
      }
    }
  });

  /// Cancels every reminder (sign-out: the next user must not get this one's).
  Future<void> cancelAll() => _enqueue(() async {
    for (final p in await _notifications.pending()) {
      await _notifications.cancel(p.id);
    }
  });

  Future<void> _enqueue(Future<void> Function() job) {
    final next = _queue.then((_) => job());
    // A failed job must not block the following ones; its caller still sees the error.
    _queue = next.catchError((Object _) {});
    return next;
  }

  ScheduledReminder _reminder(Booking booking, Duration lead, AppLocalizations l10n) {
    final doctor = booking.doctorName(l10n.localeName);
    final when = l10n.whenLabel(booking.time);
    return ScheduledReminder(
      id: reminderId(booking.id, lead),
      when: booking.startInstant.subtract(lead),
      title: l10n.reminderTitle,
      body:
          lead.inHours >= 24 ? l10n.reminderBody24(doctor, when) : l10n.reminderBody2(doctor, when),
      payload: '${booking.id}|${lead.inHours}|${booking.startsAt}|${l10n.localeName}',
    );
  }
}

/// A stable 31-bit id for one reminder of one booking (FNV-1a), so a later sync finds and
/// replaces it. Notification ids must be 32-bit ints; booking ids are longer strings.
int reminderId(String bookingId, Duration lead) {
  var hash = 0x811c9dc5;
  for (final unit in '$bookingId|${lead.inHours}'.codeUnits) {
    hash = ((hash ^ unit) * 0x01000193) & 0x7fffffff;
  }
  return hash;
}

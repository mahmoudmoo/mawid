import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/core/reminders/local_notifications.dart';
import 'package:mawid/core/reminders/plugin_local_notifications.dart';
import 'package:mawid/core/reminders/reminder_scheduler.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';

/// The platform notification facility: the plugin on devices, a no-op on the web.
final localNotificationsProvider = Provider<LocalNotifications>(
  (ref) => kIsWeb ? const NoopLocalNotifications() : PluginLocalNotifications(),
);

final reminderSchedulerProvider = Provider<ReminderScheduler>(
  (ref) => ReminderScheduler(ref.watch(localNotificationsProvider)),
);

/// Keeps the reminders equal to the signed-in patient's upcoming bookings; watched by the app
/// root. It runs on app start (the first load of the list), after every booking change (the
/// list is invalidated) and when the language changes (the text is localized). Signed out, or
/// signed in as someone who is not a patient, it removes every reminder.
///
/// A failed sync is ignored on purpose: reminders are a convenience, and the next change or app
/// start tries again; it must never surface as an error on a screen.
final reminderSyncProvider = Provider<void>((ref) {
  final scheduler = ref.watch(reminderSchedulerProvider);
  if (!scheduler.isSupported) return;
  final role = ref.watch(authNotifierProvider.select((a) => a.valueOrNull?.role));
  if (role != UserRole.patient) {
    if (!ref.read(authNotifierProvider).isLoading) {
      scheduler.cancelAll().ignore();
    }
    return;
  }
  final locale = ref.watch(localeControllerProvider);
  final upcoming = ref.watch(upcomingBookingsProvider).valueOrNull;
  if (upcoming == null) return;
  scheduler
      .sync(upcoming, l10n: lookupAppLocalizations(locale), now: ref.read(clockProvider)())
      .ignore();
});

/// Preference key: the rationale + permission prompt has been shown once.
const remindersPromptedKey = 'reminders.prompted';

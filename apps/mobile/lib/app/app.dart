import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/app/router.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/core/reminders/reminder_providers.dart';
import 'package:mawid/features/notifications/presentation/notification_providers.dart';

/// Root widget. The locale comes from [localeControllerProvider]; `MaterialApp` derives the
/// text direction from it, so Arabic is RTL everywhere without per-screen code.
class MawidApp extends ConsumerWidget {
  const MawidApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final locale = ref.watch(localeControllerProvider);
    // Keeps the on-device reminders equal to the patient's upcoming bookings (a no-op on web).
    ref
      ..watch(reminderSyncProvider)
      // Polls the bell's count and announces clinic-side changes when the app returns (patients).
      ..watch(notificationSyncProvider);
    return MaterialApp.router(
      onGenerateTitle: (context) => context.l10n.appTitle,
      debugShowCheckedModeBanner: false,
      locale: locale,
      supportedLocales: supportedLocales,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: buildAppTheme(locale),
      routerConfig: ref.watch(routerProvider),
    );
  }
}

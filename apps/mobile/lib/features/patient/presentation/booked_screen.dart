import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/core/reminders/reminder_providers.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';

/// Success screen (`m-booked`). [booking] arrives with the navigation; when the screen is
/// reached without it (a reload) it is looked up in the patient's upcoming bookings.
class BookedScreen extends ConsumerStatefulWidget {
  const BookedScreen({required this.bookingId, this.booking, super.key});

  final String bookingId;
  final Booking? booking;

  @override
  ConsumerState<BookedScreen> createState() => _BookedScreenState();
}

class _BookedScreenState extends ConsumerState<BookedScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _announce());
  }

  Future<void> _announce() async {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(context.l10n.snackBooked)));
    final scheduler = ref.read(reminderSchedulerProvider);
    final prefs = ref.read(sharedPreferencesProvider);
    if (!scheduler.isSupported || (prefs.getBool(remindersPromptedKey) ?? false)) return;
    await prefs.setBool(remindersPromptedKey, true);
    if (!mounted) return;
    // Explain before the system prompt: Android 13 only lets the app ask once, and a bare
    // permission dialog on the success screen would read as noise.
    final allow = await showDialog<bool>(
      context: context,
      builder: (context) {
        final l10n = context.l10n;
        return AlertDialog(
          title: Text(l10n.remindersRationaleTitle),
          content: Text(l10n.remindersRationaleBody),
          actions: [
            TextButton(
              key: const Key('reminders-not-now'),
              onPressed: () => Navigator.of(context).pop(false),
              child: Text(l10n.remindersNotNow),
            ),
            FilledButton(
              key: const Key('reminders-allow'),
              onPressed: () => Navigator.of(context).pop(true),
              child: Text(l10n.remindersAllow),
            ),
          ],
        );
      },
    );
    if (allow ?? false) await scheduler.requestPermission();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final languageCode = Localizations.localeOf(context).languageCode;
    final booking =
        widget.booking ??
        ref
            .watch(upcomingBookingsProvider)
            .valueOrNull
            ?.where((b) => b.id == widget.bookingId)
            .firstOrNull;
    final supportsReminders = ref.watch(reminderSchedulerProvider).isSupported;
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(
        leading: BackButton(onPressed: () => context.go(AppRoutes.patientHome)),
        title: Text(l10n.confirmTitle),
      ),
      body: ListView(
        padding: const EdgeInsetsDirectional.fromSTEB(20, 40, 20, 20),
        children: [
          Center(
            child: Container(
              width: 76,
              height: 76,
              decoration: const BoxDecoration(color: Color(0xFFDCFCE7), shape: BoxShape.circle),
              child: const Icon(Icons.check_rounded, size: 40, color: Color(0xFF15803D)),
            ),
          ),
          const SizedBox(height: 20),
          Text(
            l10n.bookedTitle,
            key: const Key('booked-title'),
            textAlign: TextAlign.center,
            style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          Text(
            supportsReminders ? l10n.bookedSubtitle : l10n.bookedSubtitleNoReminders,
            textAlign: TextAlign.center,
            style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 20),
          if (booking != null)
            Container(
              padding: const EdgeInsetsDirectional.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Column(
                children: [
                  Text(
                    '${booking.doctorName(languageCode)} · ${booking.specialty.name(languageCode)}',
                    key: const Key('booked-doctor'),
                    textAlign: TextAlign.center,
                    style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    l10n.whenLabel(booking.time),
                    key: const Key('booked-when'),
                    style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    booking.code,
                    key: const Key('booked-code'),
                    style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 16),
          FilledButton(
            key: const Key('view-bookings-button'),
            onPressed: () {
              // Reset the Home tab first, or it would keep showing this success screen later.
              final router = GoRouter.of(context)..go(AppRoutes.patientHome);
              WidgetsBinding.instance.addPostFrameCallback(
                (_) => router.go(AppRoutes.patientBookings),
              );
            },
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
              backgroundColor: brandTeal,
            ),
            child: Text(l10n.bookedViewBookings),
          ),
          const SizedBox(height: 10),
          OutlinedButton(
            key: const Key('back-home-button'),
            onPressed: () => context.go(AppRoutes.patientHome),
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(l10n.bookedBackHome),
          ),
        ],
      ),
    );
  }
}

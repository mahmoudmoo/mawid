import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/failure_view.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/booking/presentation/booking_messages.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/features/patient/presentation/doctor_avatar.dart';

const _danger = Color(0xFFB91C1C);

/// The patient's bookings tab (`m-bookings`): upcoming (with reschedule and cancel) and past.
class MyBookingsScreen extends ConsumerWidget {
  const MyBookingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final upcoming = ref.watch(upcomingBookingsProvider);
    final past = ref.watch(pastBookingsProvider);
    final error = upcoming.error ?? past.error;

    Future<void> refresh() async {
      refreshBookings(ref.invalidate);
      await Future.wait([
        ref.read(upcomingBookingsProvider.future).catchError((Object _) => <Booking>[]),
        ref.read(pastBookingsProvider.future).catchError((Object _) => <Booking>[]),
      ]);
    }

    final Widget body;
    if (error != null && !(upcoming.hasValue && past.hasValue)) {
      body = FailureView(error: error, onRetry: () => refreshBookings(ref.invalidate));
    } else if (!upcoming.hasValue || !past.hasValue) {
      body = const Center(child: CircularProgressIndicator());
    } else {
      body = RefreshIndicator(
        onRefresh: refresh,
        child: _Lists(upcoming: upcoming.requireValue, past: past.requireValue),
      );
    }
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.bookingsTitle),
        titleTextStyle: Theme.of(
          context,
        ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
      ),
      body: body,
    );
  }
}

class _Lists extends StatelessWidget {
  const _Lists({required this.upcoming, required this.past});

  final List<Booking> upcoming;
  final List<Booking> past;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    return ListView(
      key: const Key('bookings-list'),
      // Pull-to-refresh also has to work when the list is shorter than the screen.
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsetsDirectional.fromSTEB(20, 4, 20, 20),
      children: [
        _Heading(l10n.bookingsUpcoming),
        if (upcoming.isEmpty)
          const _Empty()
        else
          for (final booking in upcoming)
            _UpcomingCard(key: ValueKey(booking.id), booking: booking),
        if (past.isNotEmpty) ...[
          const SizedBox(height: 12),
          _Heading(l10n.bookingsPast),
          for (final booking in past) _PastCard(booking: booking),
        ],
        const SizedBox(height: 16),
        Text(l10n.bookingsReminderNote, style: textTheme.bodySmall?.copyWith(color: muted)),
      ],
    );
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.only(top: 8, bottom: 10),
    child: Text(
      text,
      style: Theme.of(context).textTheme.titleSmall?.copyWith(
        fontWeight: FontWeight.w700,
        color: Theme.of(context).colorScheme.onSurfaceVariant,
      ),
    ),
  );
}

class _Empty extends StatelessWidget {
  const _Empty();

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Container(
      key: const Key('bookings-empty'),
      padding: const EdgeInsetsDirectional.all(24),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
      ),
      child: Column(
        children: [
          Text(
            l10n.bookingsEmptyTitle,
            style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 6),
          Text(l10n.bookingsEmptyBody, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton(
            key: const Key('find-doctor-button'),
            onPressed: () => context.go(AppRoutes.patientHome),
            style: FilledButton.styleFrom(backgroundColor: brandTeal),
            child: Text(l10n.bookingsFindDoctor),
          ),
        ],
      ),
    );
  }
}

class _CardShell extends StatelessWidget {
  const _CardShell({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsetsDirectional.only(bottom: 12),
    padding: const EdgeInsetsDirectional.all(16),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(20),
      border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
    ),
    child: child,
  );
}

/// Avatar, name and specialty, with the status pill at the end.
class _Header extends StatelessWidget {
  const _Header({required this.booking});

  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final languageCode = Localizations.localeOf(context).languageCode;
    final textTheme = Theme.of(context).textTheme;
    final name = booking.doctorName(languageCode);
    return Row(
      children: [
        DoctorAvatar(id: booking.doctorId, initials: _initials(name), size: 44),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(name, style: textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
              Text(
                booking.specialty.name(languageCode),
                style: textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
        _StatusPill(booking.status, rescheduled: booking.wasRescheduled),
      ],
    );
  }

  /// First letters of the first two words after the title ("د." / "Dr.").
  static String _initials(String name) {
    final words = name.split(' ').where((w) => w.isNotEmpty && !w.endsWith('.')).toList();
    return words.take(2).map((w) => String.fromCharCode(w.runes.first)).join();
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill(this.status, {this.rescheduled = false});

  final BookingStatus status;

  /// A cancelled booking that was moved: neutral "Rescheduled", not the red "Cancelled".
  final bool rescheduled;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final (label, background, foreground) = switch (status) {
      BookingStatus.cancelled when rescheduled => (
        l10n.statusRescheduled,
        const Color(0xFFE2E8F0),
        const Color(0xFF334155),
      ),
      BookingStatus.confirmed => (
        l10n.statusConfirmed,
        const Color(0xFFDCFCE7),
        const Color(0xFF15803D),
      ),
      BookingStatus.cancelled => (l10n.statusCancelled, const Color(0xFFFEE2E2), _danger),
      BookingStatus.attended => (
        l10n.statusAttended,
        const Color(0xFFE0F2FE),
        const Color(0xFF075985),
      ),
      BookingStatus.noShow => (l10n.statusNoShow, const Color(0xFFFEF3C7), const Color(0xFF92400E)),
      BookingStatus.completed => (
        l10n.statusCompleted,
        const Color(0xFFE0F2FE),
        const Color(0xFF075985),
      ),
    };
    return Container(
      padding: const EdgeInsetsDirectional.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(20)),
      child: Text(
        label,
        key: const Key('status-pill'),
        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: foreground),
      ),
    );
  }
}

String _sourceLabel(AppLocalizations l10n, BookingSource source) => switch (source) {
  BookingSource.app => l10n.sourceApp,
  BookingSource.agent => l10n.sourceAgent,
  BookingSource.phone => l10n.sourcePhone,
};

class _PastCard extends StatelessWidget {
  const _PastCard({required this.booking});

  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final textStyle = Theme.of(
      context,
    ).textTheme.bodySmall?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant);
    final movedTo = booking.rescheduledToTime;
    return _CardShell(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header(booking: booking),
          const SizedBox(height: 10),
          Text('${l10n.whenLabel(booking.time)} · ${booking.code}', style: textStyle),
          if (booking.wasRescheduled && movedTo != null) ...[
            const SizedBox(height: 4),
            Text(
              l10n.bookingMovedTo(l10n.whenLabel(movedTo)),
              key: const Key('moved-to'),
              style: textStyle?.copyWith(fontWeight: FontWeight.w600),
            ),
          ],
        ],
      ),
    );
  }
}

class _UpcomingCard extends ConsumerStatefulWidget {
  const _UpcomingCard({required this.booking, super.key});

  final Booking booking;

  @override
  ConsumerState<_UpcomingCard> createState() => _UpcomingCardState();
}

class _UpcomingCardState extends ConsumerState<_UpcomingCard> {
  bool _confirming = false;
  bool _busy = false;

  Future<void> _cancel() async {
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await ref.read(bookingActionsProvider).cancel(widget.booking.id);
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l10n.snackCancelled)));
    } on Object catch (error) {
      if (mounted) setState(() => _busy = false);
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(bookingFailureMessage(l10n, error))));
      // The list may be stale (cancelled elsewhere, window closed): reload it.
      refreshBookings(ref.invalidate);
      refreshAvailability(ref.invalidate);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final booking = widget.booking;
    final scheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final changeable = booking.canChange(ref.watch(clockProvider)());
    return _CardShell(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header(booking: booking),
          const SizedBox(height: 12),
          Row(
            children: [
              Icon(Icons.calendar_today_outlined, size: 18, color: scheme.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  l10n.whenLabel(booking.time),
                  key: const Key('booking-when'),
                  style: textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            l10n.bookingMeta(_sourceLabel(l10n, booking.source), booking.code),
            style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
          ),
          if (booking.needsReschedule) ...[
            const SizedBox(height: 6),
            Text(
              l10n.bookingNeedsReschedule,
              key: const Key('needs-reschedule'),
              style: textTheme.bodySmall?.copyWith(color: _danger, fontWeight: FontWeight.w600),
            ),
          ],
          const SizedBox(height: 12),
          if (_confirming)
            _CancelConfirm(
              busy: _busy,
              onKeep: () => setState(() => _confirming = false),
              onConfirm: _cancel,
            )
          else
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    key: Key('reschedule-${booking.id}'),
                    onPressed:
                        changeable
                            ? () => context.push(
                              AppRoutes.patientReschedule(
                                booking.id,
                                booking.doctorId,
                                booking.startsAt,
                              ),
                            )
                            : null,
                    child: Text(l10n.bookingReschedule),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton(
                    key: Key('cancel-${booking.id}'),
                    onPressed: changeable ? () => setState(() => _confirming = true) : null,
                    style: OutlinedButton.styleFrom(foregroundColor: _danger),
                    child: Text(l10n.bookingCancel),
                  ),
                ),
              ],
            ),
          if (!changeable) ...[
            const SizedBox(height: 8),
            Text(
              l10n.bookingLocked,
              key: Key('locked-${booking.id}'),
              style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
            ),
          ],
        ],
      ),
    );
  }
}

class _CancelConfirm extends StatelessWidget {
  const _CancelConfirm({required this.busy, required this.onKeep, required this.onConfirm});

  final bool busy;
  final VoidCallback onKeep;
  final VoidCallback onConfirm;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(l10n.bookingCancelQuestion, style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                key: const Key('cancel-keep'),
                onPressed: busy ? null : onKeep,
                child: Text(l10n.bookingCancelKeep),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: FilledButton(
                key: const Key('cancel-yes'),
                onPressed: busy ? null : onConfirm,
                style: FilledButton.styleFrom(backgroundColor: _danger),
                child:
                    busy
                        ? const SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                        )
                        : Text(l10n.bookingCancelYes),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

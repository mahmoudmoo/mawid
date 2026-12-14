import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/widgets/failure_view.dart';
import 'package:mawid/features/auth/presentation/account_menu.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/features/doctor/presentation/today_providers.dart';

/// How often the list reloads while the tab is on screen (and the "has it started" check
/// re-runs, so the buttons enable themselves at the visit's start time).
const Duration todayRefreshInterval = Duration(seconds: 60);

/// Doctor "Today" tab (`m-today`): the day's patients in order, who is next, and attendance
/// marking.
class DoctorTodayScreen extends ConsumerStatefulWidget {
  const DoctorTodayScreen({super.key});

  @override
  ConsumerState<DoctorTodayScreen> createState() => _DoctorTodayScreenState();
}

class _DoctorTodayScreenState extends ConsumerState<DoctorTodayScreen> with WidgetsBindingObserver {
  Timer? _timer;
  bool _foreground = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(todayRefreshInterval, (_) => _tick());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final resumed = state == AppLifecycleState.resumed;
    // Coming back to the app: do not wait up to a minute for fresh data.
    if (resumed && !_foreground) _tick(force: true);
    _foreground = resumed;
  }

  /// Reloads silently (the old list stays until the new one arrives) and re-checks the clock.
  /// Does nothing while the tab is hidden behind another tab or the app is in the background.
  void _tick({bool force = false}) {
    if (!mounted || !(force || _foreground) || !TickerMode.of(context)) return;
    ref.invalidate(dayScheduleProvider(ref.read(dayOffsetProvider)));
    setState(() {});
  }

  Future<void> _pullToRefresh() async {
    final offset = ref.read(dayOffsetProvider);
    try {
      ref.invalidate(dayScheduleProvider(offset));
      await ref.read(dayScheduleProvider(offset).future);
    } on Object {
      // The error shows through the provider state.
    }
  }

  @override
  Widget build(BuildContext context) {
    final offset = ref.watch(dayOffsetProvider);
    final schedule = ref.watch(dayScheduleProvider(offset));
    final now = ref.watch(clockProvider)();

    final List<Widget> body;
    if (schedule.hasValue) {
      body = _dayBody(schedule.requireValue, offset, now);
    } else if (schedule.hasError) {
      body = [
        FailureView(
          error: schedule.error!,
          onRetry: () => ref.invalidate(dayScheduleProvider(offset)),
        ),
      ];
    } else {
      body = const [
        Padding(
          padding: EdgeInsetsDirectional.only(top: 48),
          child: Center(child: CircularProgressIndicator(key: Key('today-loading'))),
        ),
      ];
    }

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          onRefresh: _pullToRefresh,
          child: ListView(
            key: const Key('today-list'),
            // Pull-to-refresh also has to work when the list is shorter than the screen.
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsetsDirectional.fromSTEB(20, 12, 20, 20),
            children: [
              _Header(offset: offset, now: now),
              const SizedBox(height: 12),
              _DaySwitch(selected: offset),
              const SizedBox(height: 12),
              ...body,
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _dayBody(List<DoctorBooking> bookings, int offset, DateTime now) {
    final stats = statsOf(bookings);
    final next = offset == 0 ? nextPatient(bookings, now) : null;
    return [
      _Stats(stats: stats, offset: offset),
      if (next != null) ...[const SizedBox(height: 12), _NextPatient(booking: next)],
      const SizedBox(height: 12),
      if (bookings.isEmpty)
        const _Empty()
      else
        for (final booking in bookings)
          _VisitCard(key: ValueKey(booking.id), booking: booking, offset: offset, now: now),
    ];
  }
}

class _Header extends ConsumerWidget {
  const _Header({required this.offset, required this.now});

  final int offset;
  final DateTime now;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final user = ref.watch(authNotifierProvider).valueOrNull?.user;
    // The doctor profile carries the localized display name; the account name is English-only,
    // so it is only the fallback while loading or when there is no profile.
    final doctorId = user?.doctorId;
    final profile = doctorId == null ? null : ref.watch(doctorProvider(doctorId)).valueOrNull;
    // Profile names already carry the title ("د. أحمد سمير"); the account name does not.
    final title =
        profile?.name(Localizations.localeOf(context).languageCode) ??
        l10n.todayDoctorName(user?.fullName ?? '');
    final day = DateTime(now.year, now.month, now.day + offset);
    final relative = switch (offset) {
      -1 => l10n.todayYesterday,
      1 => l10n.todayTomorrow,
      _ => l10n.todayToday,
    };
    return Row(
      key: const Key('today-header'),
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${l10n.dayLabel(day)} · $relative',
                key: const Key('today-date'),
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              Text(
                title,
                key: const Key('today-doctor'),
                style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
              ),
            ],
          ),
        ),
        const AccountMenu(),
      ],
    );
  }
}

/// Yesterday / Today / Tomorrow. Chips sit in a [Row], so the order mirrors in Arabic.
class _DaySwitch extends ConsumerWidget {
  const _DaySwitch({required this.selected});

  final int selected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final labels = {-1: l10n.todayYesterday, 0: l10n.todayToday, 1: l10n.todayTomorrow};
    return Row(
      children: [
        for (final entry in labels.entries) ...[
          if (entry.key != -1) const SizedBox(width: 8),
          Expanded(
            child: ChoiceChip(
              key: Key('day-${entry.key}'),
              label: SizedBox(
                width: double.infinity,
                child: Text(entry.value, textAlign: TextAlign.center),
              ),
              selected: selected == entry.key,
              showCheckmark: false,
              onSelected: (_) => ref.read(dayOffsetProvider.notifier).state = entry.key,
            ),
          ),
        ],
      ],
    );
  }
}

class _Stats extends StatelessWidget {
  const _Stats({required this.stats, required this.offset});

  final DayStats stats;
  final int offset;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    // The first tile counts the selected day's visits, so it must not say "Today" on other days.
    final totalLabel = switch (offset) {
      -1 => l10n.todayYesterday,
      1 => l10n.todayTomorrow,
      _ => l10n.todayStatToday,
    };
    return Row(
      children: [
        _Tile(key: const Key('stat-total'), value: stats.total, label: totalLabel),
        const SizedBox(width: 10),
        _Tile(key: const Key('stat-seen'), value: stats.seen, label: l10n.todayStatSeen),
        const SizedBox(width: 10),
        _Tile(key: const Key('stat-left'), value: stats.left, label: l10n.todayStatLeft),
      ],
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.value, required this.label, super.key});

  final int value;
  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Expanded(
      child: Semantics(
        label: '$label $value',
        excludeSemantics: true,
        child: Container(
          padding: const EdgeInsetsDirectional.symmetric(vertical: 12),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: theme.colorScheme.outlineVariant),
          ),
          child: Column(
            children: [
              Text(
                '$value',
                key: const Key('stat-value'),
                style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
              ),
              Text(
                label,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NextPatient extends StatelessWidget {
  const _NextPatient({required this.booking});

  final DoctorBooking booking;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    return Container(
      key: const Key('next-patient'),
      width: double.infinity,
      padding: const EdgeInsetsDirectional.symmetric(horizontal: 16, vertical: 14),
      decoration: BoxDecoration(color: brandTeal, borderRadius: BorderRadius.circular(16)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.todayNextPatient, style: textTheme.bodySmall?.copyWith(color: Colors.white70)),
          Text(
            '${l10n.clock(booking.time.minutes)} · ${booking.patientName}',
            style: textTheme.titleMedium?.copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty();

  @override
  Widget build(BuildContext context) => Container(
    key: const Key('today-empty'),
    padding: const EdgeInsetsDirectional.all(24),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(20),
      border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
    ),
    child: Center(
      child: Text(
        context.l10n.todayEmpty,
        textAlign: TextAlign.center,
        style: Theme.of(context).textTheme.bodyMedium,
      ),
    ),
  );
}

/// One visit: time, patient, status, and the buttons for what the doctor can do with it.
class _VisitCard extends ConsumerStatefulWidget {
  const _VisitCard({required this.booking, required this.offset, required this.now, super.key});

  final DoctorBooking booking;
  final int offset;
  final DateTime now;

  @override
  ConsumerState<_VisitCard> createState() => _VisitCardState();
}

class _VisitCardState extends ConsumerState<_VisitCard> {
  /// A tap is ignored while its request is in flight, so a double tap sends one request.
  bool _busy = false;

  Future<void> _mark(BookingStatus status) async {
    if (_busy) return;
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    final failure = await ref
        .read(dayScheduleProvider(widget.offset).notifier)
        .mark(widget.booking.id, status);
    if (mounted) setState(() => _busy = false);
    if (failure != null) {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(_failureMessage(l10n, failure))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final booking = widget.booking;
    final started = booking.hasStarted(widget.now);
    return Container(
      margin: const EdgeInsetsDirectional.only(bottom: 12),
      padding: const EdgeInsetsDirectional.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: theme.colorScheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: 76,
                child: Text(
                  l10n.clock(booking.time.minutes),
                  key: const Key('visit-time'),
                  style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      booking.patientName,
                      key: const Key('visit-patient'),
                      style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    Text(
                      l10n.todayVisit,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              _StatusPill(booking.status),
            ],
          ),
          if (booking.source == BookingSource.agent) ...[
            const SizedBox(height: 8),
            const _ViaAssistant(),
          ],
          if (booking.status != BookingStatus.completed) ...[
            const SizedBox(height: 12),
            if (booking.status == BookingStatus.confirmed)
              Row(
                children: [
                  Expanded(
                    child: FilledButton(
                      key: Key('attended-${booking.id}'),
                      onPressed: started && !_busy ? () => _mark(BookingStatus.attended) : null,
                      style: FilledButton.styleFrom(
                        backgroundColor: brandTeal,
                        minimumSize: const Size.fromHeight(46),
                      ),
                      child: Text(l10n.statusAttended),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton(
                      key: Key('no-show-${booking.id}'),
                      onPressed: started && !_busy ? () => _mark(BookingStatus.noShow) : null,
                      style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                      child: Text(l10n.statusNoShow),
                    ),
                  ),
                ],
              )
            else
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: OutlinedButton(
                  key: Key('undo-${booking.id}'),
                  onPressed: _busy ? null : () => _mark(BookingStatus.confirmed),
                  style: OutlinedButton.styleFrom(minimumSize: const Size(72, 46)),
                  child: Text(l10n.todayUndo),
                ),
              ),
          ],
        ],
      ),
    );
  }
}

/// The text for a failed attendance change. Branches on the error code only.
String _failureMessage(AppLocalizations l10n, AppFailure failure) => switch (failure.code) {
  AppErrorCode.bookingNotStarted => l10n.todayNotStarted,
  AppErrorCode.bookingNotActive => l10n.errorBookingNotActive,
  AppErrorCode.network => l10n.errorNetwork,
  _ => l10n.errorGeneric,
};

class _ViaAssistant extends StatelessWidget {
  const _ViaAssistant();

  @override
  Widget build(BuildContext context) => Container(
    key: const Key('via-assistant'),
    padding: const EdgeInsetsDirectional.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(
      color: const Color(0xFFF0FDFA),
      borderRadius: BorderRadius.circular(20),
      border: Border.all(color: const Color(0xFF99F6E4)),
    ),
    child: Text(
      context.l10n.todayViaAssistant,
      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF115E59)),
    ),
  );
}

class _StatusPill extends StatelessWidget {
  const _StatusPill(this.status);

  final BookingStatus status;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final (label, background, foreground) = switch (status) {
      BookingStatus.attended => (
        l10n.statusAttended,
        const Color(0xFFDCFCE7),
        const Color(0xFF15803D),
      ),
      BookingStatus.noShow => (l10n.statusNoShow, const Color(0xFFFEF3C7), const Color(0xFF92400E)),
      BookingStatus.completed => (
        l10n.statusCompleted,
        const Color(0xFFE0F2FE),
        const Color(0xFF075985),
      ),
      BookingStatus.confirmed || BookingStatus.cancelled => (
        l10n.statusConfirmed,
        const Color(0xFFF1F5F9),
        const Color(0xFF475569),
      ),
    };
    return Container(
      padding: const EdgeInsetsDirectional.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(20)),
      child: Text(
        label,
        key: const Key('visit-status'),
        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: foreground),
      ),
    );
  }
}

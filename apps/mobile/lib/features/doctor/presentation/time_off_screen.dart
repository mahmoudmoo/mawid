import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/widgets/failure_view.dart';
import 'package:mawid/core/widgets/language_switch.dart';
import 'package:mawid/features/auth/presentation/account_menu.dart';
import 'package:mawid/features/doctor/data/dio_time_off_repository.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/features/doctor/presentation/time_off_providers.dart';
import 'package:mawid/features/doctor/presentation/week_stats_providers.dart';

/// How many upcoming days the day picker offers (the API sends 60; the design shows 30).
const int _pickerDays = 30;
const int _stepMinutes = 30;
const int _lastMinute = 24 * 60 - _stepMinutes;

/// Doctor "Time off" tab (`m-timeoff`): block hours or a day, see and unblock what is blocked.
class DoctorTimeOffScreen extends ConsumerWidget {
  const DoctorTimeOffScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final days = ref.watch(timeOffDaysProvider);
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.tabTimeOff),
        actions: const [AccountMenu(), LanguageSwitch()],
      ),
      body: days.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error:
            (error, _) => FailureView(
              error: error,
              onRetry: () {
                ref
                  ..invalidate(timeOffDaysProvider)
                  ..invalidate(timeOffListProvider);
              },
            ),
        data: (all) => _TimeOffBody(days: all.take(_pickerDays).toList()),
      ),
    );
  }
}

class _TimeOffBody extends ConsumerWidget {
  const _TimeOffBody({required this.days});

  final List<TimeOffDay> days;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    return ListView(
      padding: const EdgeInsetsDirectional.all(16),
      children: [
        Text(l10n.timeOffIntro, style: textTheme.bodyMedium),
        const SizedBox(height: 16),
        _BlockForm(days: days),
        const SizedBox(height: 24),
        Text(l10n.timeOffBlockedTitle, style: textTheme.titleMedium),
        const SizedBox(height: 8),
        const _BlockedList(),
        const SizedBox(height: 16),
        const _WeekSummary(),
      ],
    );
  }
}

class _BlockForm extends ConsumerStatefulWidget {
  const _BlockForm({required this.days});

  final List<TimeOffDay> days;

  @override
  ConsumerState<_BlockForm> createState() => _BlockFormState();
}

class _BlockFormState extends ConsumerState<_BlockForm> {
  final _reason = TextEditingController();
  late String? _date = _firstOpen(widget.days)?.date;
  int _from = 16 * 60;
  int _to = 18 * 60;
  bool _submitted = false;
  bool _busy = false;

  static TimeOffDay? _firstOpen(List<TimeOffDay> days) {
    for (final day in days) {
      if (day.open) return day;
    }
    return null;
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  bool get _endBeforeStart => _to <= _from;

  Future<void> _submit() async {
    setState(() => _submitted = true);
    final day = widget.days.where((d) => d.date == _date).firstOrNull;
    if (day == null || _endBeforeStart) return;

    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final result = await ref
          .read(timeOffRepositoryProvider)
          .block(startsAt: day.instantAt(_from), endsAt: day.instantAt(_to), reason: _reason.text);
      ref.invalidate(timeOffListProvider);
      if (!mounted) return;
      _reason.clear();
      setState(() => _submitted = false);
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            result.affectedBookings > 0
                ? l10n.timeOffAffected(result.affectedBookings)
                : l10n.timeOffBlocked,
          ),
        ),
      );
    } on AppFailure catch (failure) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            failure.code == AppErrorCode.network ? l10n.errorNetwork : l10n.errorGeneric,
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  List<DropdownMenuItem<int>> _times(AppLocalizations l10n, {required int first}) => [
    for (var m = first; m <= _lastMinute; m += _stepMinutes)
      DropdownMenuItem(value: m, child: Text(l10n.clock(m))),
  ];

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;

    if (_date == null) {
      return Card(
        child: Padding(
          padding: const EdgeInsetsDirectional.all(16),
          child: Text(l10n.timeOffNoOpenDays, key: const Key('time-off-no-open-days')),
        ),
      );
    }

    return Card(
      child: Padding(
        padding: const EdgeInsetsDirectional.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DropdownButtonFormField<String>(
              key: const Key('time-off-day'),
              value: _date,
              isExpanded: true,
              decoration: InputDecoration(labelText: l10n.timeOffDay),
              items: [
                for (final day in widget.days)
                  DropdownMenuItem(
                    key: Key('time-off-day-${day.date}'),
                    value: day.date,
                    enabled: day.open,
                    child: Text(
                      day.open
                          ? l10n.dayLabel(day.calendarDate)
                          : l10n.timeOffClosedDay(l10n.dayLabel(day.calendarDate)),
                      style: day.open ? null : TextStyle(color: Theme.of(context).disabledColor),
                    ),
                  ),
              ],
              onChanged: (value) => setState(() => _date = value),
            ),
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: DropdownButtonFormField<int>(
                    key: const Key('time-off-from'),
                    value: _from,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: l10n.timeOffFrom),
                    items: _times(l10n, first: 0),
                    onChanged: (value) => setState(() => _from = value ?? _from),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: DropdownButtonFormField<int>(
                    key: const Key('time-off-to'),
                    value: _to,
                    isExpanded: true,
                    decoration: InputDecoration(
                      labelText: l10n.timeOffTo,
                      errorText: _submitted && _endBeforeStart ? l10n.timeOffEndBeforeStart : null,
                      errorMaxLines: 2,
                    ),
                    items: _times(l10n, first: _stepMinutes),
                    onChanged: (value) => setState(() => _to = value ?? _to),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('time-off-reason'),
              controller: _reason,
              maxLength: 200,
              decoration: InputDecoration(
                labelText: l10n.timeOffReason,
                hintText: l10n.timeOffReasonHint,
                counterText: '',
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('time-off-block'),
              onPressed: _busy ? null : _submit,
              child: Text(_busy ? l10n.timeOffBlocking : l10n.timeOffBlock),
            ),
            const SizedBox(height: 8),
            Text(l10n.timeOffNotifyInfo, style: textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

class _BlockedList extends ConsumerWidget {
  const _BlockedList();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final blocks = ref.watch(timeOffListProvider);
    return blocks.when(
      loading:
          () => const Padding(
            padding: EdgeInsetsDirectional.all(16),
            child: Center(child: CircularProgressIndicator()),
          ),
      error:
          (error, _) =>
              FailureView(error: error, onRetry: () => ref.invalidate(timeOffListProvider)),
      data: (list) {
        if (list.isEmpty) {
          return Padding(
            padding: const EdgeInsetsDirectional.symmetric(vertical: 8),
            child: Text(l10n.timeOffEmpty, key: const Key('time-off-empty')),
          );
        }
        return Column(children: [for (final block in list) _BlockedTile(block: block)]);
      },
    );
  }
}

/// `Sunday 13 December · 4:00 PM – 6:00 PM`, or both dates when the block spans days.
String describeBlock(AppLocalizations l10n, TimeOffBlock block) {
  DateTime date(WallTime t) {
    final p = t.date.split('-').map(int.parse).toList();
    return DateTime.utc(p[0], p[1], p[2]);
  }

  if (block.start.date == block.end.date) {
    return l10n.timeOffWhen(
      l10n.dayLabel(date(block.start)),
      l10n.clock(block.start.minutes),
      l10n.clock(block.end.minutes),
    );
  }
  return l10n.timeOffWhenSpan(
    l10n.timeOffDateTime(l10n.dayLabel(date(block.start)), l10n.clock(block.start.minutes)),
    l10n.timeOffDateTime(l10n.dayLabel(date(block.end)), l10n.clock(block.end.minutes)),
  );
}

class _BlockedTile extends ConsumerWidget {
  const _BlockedTile({required this.block});

  final TimeOffBlock block;

  Future<void> _confirmUnblock(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    final when = describeBlock(l10n, block);
    final confirmed = await showDialog<bool>(
      context: context,
      builder:
          (dialog) => AlertDialog(
            title: Text(l10n.timeOffUnblockTitle),
            content: Text(l10n.timeOffUnblockBody(when)),
            actions: [
              TextButton(
                key: const Key('unblock-cancel'),
                onPressed: () => Navigator.of(dialog).pop(false),
                child: Text(l10n.cancel),
              ),
              FilledButton(
                key: const Key('unblock-confirm'),
                onPressed: () => Navigator.of(dialog).pop(true),
                child: Text(l10n.timeOffUnblock),
              ),
            ],
          ),
    );
    if (confirmed != true) return;
    try {
      await ref.read(timeOffRepositoryProvider).unblock(block.id);
      ref.invalidate(timeOffListProvider);
      messenger.showSnackBar(SnackBar(content: Text(l10n.timeOffUnblocked)));
    } on AppFailure catch (failure) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            failure.code == AppErrorCode.network ? l10n.errorNetwork : l10n.errorGeneric,
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    final reason = block.reason;
    return Card(
      child: Padding(
        padding: const EdgeInsetsDirectional.all(12),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    describeBlock(l10n, block),
                    style: textTheme.titleSmall,
                    key: Key('time-off-block-${block.id}'),
                  ),
                  if (reason != null && reason.isNotEmpty) Text(reason, style: textTheme.bodySmall),
                ],
              ),
            ),
            const SizedBox(width: 8),
            OutlinedButton(
              key: Key('unblock-${block.id}'),
              onPressed: () => _confirmUnblock(context, ref),
              child: Text(l10n.timeOffUnblock),
            ),
          ],
        ),
      ),
    );
  }
}

/// "This week" card: the doctor's bookings, how many came through the assistant and the no-show
/// share. It is a side note to the time-off form, so a failed or slow load shows dashes instead of
/// blocking the screen with an error.
class _WeekSummary extends ConsumerWidget {
  const _WeekSummary();

  /// `4.2%`; whole numbers drop the decimal. Latin digits in both languages, like the clock.
  static String _percent(double? value) {
    if (value == null) return '—';
    final text = value == value.roundToDouble() ? value.toInt().toString() : value.toString();
    return '$text%';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    final stats = ref.watch(weekStatsProvider).valueOrNull;
    // A loaded week with no outcomes yet has no no-show share: that dash is a deliberate empty
    // state, so screen readers get "no data yet" instead of "dash".
    final noShowsEmpty = stats != null && stats.noShowPct == null;
    Widget stat(Key key, String value, String label, {bool empty = false}) => Expanded(
      child: Semantics(
        label: empty ? '$label: ${l10n.timeOffWeekNoData}' : null,
        excludeSemantics: empty,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(value, key: key, style: textTheme.headlineSmall),
            Text(label, style: textTheme.bodySmall),
          ],
        ),
      ),
    );
    return Card(
      key: const Key('time-off-week-summary'),
      child: Padding(
        padding: const EdgeInsetsDirectional.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(l10n.timeOffWeekTitle, style: textTheme.titleSmall),
            const SizedBox(height: 8),
            Row(
              children: [
                stat(
                  const Key('week-bookings'),
                  stats?.bookings.toString() ?? '—',
                  l10n.timeOffWeekBookings,
                ),
                stat(
                  const Key('week-assistant'),
                  stats?.viaAssistant.toString() ?? '—',
                  l10n.timeOffWeekAssistant,
                ),
                stat(
                  const Key('week-no-shows'),
                  _percent(stats?.noShowPct),
                  l10n.timeOffWeekNoShows,
                  empty: noShowsEmpty,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

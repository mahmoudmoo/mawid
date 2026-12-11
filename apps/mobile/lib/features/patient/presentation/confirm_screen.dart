import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/widgets/failure_view.dart';
import 'package:mawid/features/booking/presentation/booking_messages.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';

/// Confirmation of a picked slot (`m-confirm`): the summary, the payment note, and the button
/// that books it.
class ConfirmScreen extends ConsumerWidget {
  const ConfirmScreen({required this.doctorId, required this.startsAt, super.key});

  final String doctorId;
  final String? startsAt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final time = _parse(startsAt);
    final appBar = AppBar(leading: const BackButton(), title: Text(l10n.confirmTitle));
    if (time == null) {
      // A hand-edited or stale link: nothing to book.
      return Scaffold(
        appBar: appBar,
        body: Center(child: Text(l10n.errorGeneric, textAlign: TextAlign.center)),
      );
    }
    final doctor = ref.watch(doctorProvider(doctorId));
    return Scaffold(
      appBar: appBar,
      body: doctor.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error:
            (error, _) =>
                FailureView(error: error, onRetry: () => ref.invalidate(doctorProvider(doctorId))),
        data: (d) => _Body(doctor: d, time: time, startsAt: startsAt!),
      ),
    );
  }

  static WallTime? _parse(String? value) {
    if (value == null) return null;
    try {
      return WallTime.parse(value);
    } on FormatException {
      return null;
    }
  }
}

/// Back to the slot picker; a deep-linked confirm screen has nothing to pop, so it goes there.
void _backToPicker(BuildContext context, String doctorId) =>
    context.canPop() ? context.pop() : context.go(AppRoutes.patientDoctor(doctorId));

class _Body extends ConsumerWidget {
  const _Body({required this.doctor, required this.time, required this.startsAt});

  final Doctor doctor;
  final WallTime time;
  final String startsAt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final languageCode = Localizations.localeOf(context).languageCode;
    final args = (doctorId: doctor.id, startsAt: startsAt);
    final state = ref.watch(confirmProvider(args));

    ref.listen(confirmProvider(args), (previous, next) {
      final booking = next.booked;
      if (booking != null && previous?.booked == null) {
        context.go(AppRoutes.patientBooked(booking.id), extra: booking);
        return;
      }
      final failure = next.failure;
      if (failure == null || failure == previous?.failure) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(bookingFailureMessage(l10n, failure))));
      // The slot is gone: back to the picker, whose slots were just reloaded.
      if (_pickAnother(failure.code)) _backToPicker(context, doctor.id);
    });

    final date = DateTime.parse(time.date);
    final scheme = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsetsDirectional.fromSTEB(20, 8, 20, 20),
      children: [
        Container(
          padding: const EdgeInsetsDirectional.symmetric(horizontal: 16, vertical: 4),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: scheme.outlineVariant),
          ),
          child: Column(
            children: [
              _Row(
                label: l10n.confirmRowDoctor,
                value: doctor.name(languageCode),
                keyName: 'doctor',
              ),
              _Row(label: l10n.confirmRowSpecialty, value: doctor.specialty.name(languageCode)),
              _Row(label: l10n.confirmRowDay, value: l10n.dayLabel(date), keyName: 'day'),
              _Row(label: l10n.confirmRowTime, value: l10n.clock(time.minutes), keyName: 'time'),
              _Row(
                label: l10n.confirmRowFee,
                value: l10n.feeEgp(doctor.feeEgp),
                keyName: 'fee',
                last: true,
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Text(
          l10n.confirmPaymentNote,
          style: Theme.of(context).textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: 20),
        FilledButton(
          key: const Key('confirm-button'),
          onPressed: state.submitting ? null : ref.read(confirmProvider(args).notifier).confirm,
          style: FilledButton.styleFrom(
            minimumSize: const Size.fromHeight(52),
            backgroundColor: brandTeal,
          ),
          child:
              state.submitting
                  ? const SizedBox.square(
                    dimension: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                  )
                  : Text(l10n.confirmAction),
        ),
        const SizedBox(height: 10),
        OutlinedButton(
          key: const Key('change-time-button'),
          onPressed: state.submitting ? null : () => _backToPicker(context, doctor.id),
          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          child: Text(l10n.confirmChangeTime),
        ),
      ],
    );
  }
}

/// The failures that mean the picked time cannot be booked any more.
bool _pickAnother(AppErrorCode code) =>
    code == AppErrorCode.slotTaken ||
    code == AppErrorCode.outsideWorkingHours ||
    code == AppErrorCode.bookingTooSoon;

class _Row extends StatelessWidget {
  const _Row({required this.label, required this.value, this.keyName, this.last = false});

  final String label;
  final String value;
  final String? keyName;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsetsDirectional.symmetric(vertical: 14),
      decoration: BoxDecoration(
        border: last ? null : Border(bottom: BorderSide(color: scheme.outlineVariant)),
      ),
      child: Row(
        children: [
          Text(label, style: TextStyle(color: scheme.onSurfaceVariant)),
          const SizedBox(width: 16),
          Expanded(
            child: Text(
              value,
              key: keyName == null ? null : Key('confirm-$keyName'),
              textAlign: TextAlign.end,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }
}

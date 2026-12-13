import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/failure_view.dart';
import 'package:mawid/features/booking/domain/availability.dart';
import 'package:mawid/features/booking/presentation/booking_messages.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';
import 'package:mawid/features/patient/presentation/doctor_avatar.dart';

const _slotBorder = Color(0xFF99E6DB);
const _takenFill = Color(0xFFF1F5F9);
const _currentFill = Color(0xFFE6FAF6);

/// A doctor's profile and slot picker (`m-doctor`): pick one of the next 14 days, then a free
/// time, then continue to the confirmation (MAW-16).
class DoctorProfileScreen extends ConsumerWidget {
  const DoctorProfileScreen({
    required this.doctorId,
    this.rescheduleBookingId,
    this.currentStartsAt,
    super.key,
  });

  final String doctorId;

  /// Set when the patient is moving an existing booking: the slot then goes to the reschedule
  /// endpoint instead of the confirm screen.
  final String? rescheduleBookingId;

  /// The booking being moved: the picker opens on its day and marks its time as the current one.
  final String? currentStartsAt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final doctor = ref.watch(doctorProvider(doctorId));
    final availability = ref.watch(availabilityProvider(doctorId));
    final selection = ref.watch(slotSelectionProvider(doctorId));

    // The picked day; until then the booking's own day when rescheduling (if it can still be
    // picked), else the first day with something free.
    final data = availability.valueOrNull;
    final currentDay = _currentDay(data);
    final dayDate = selection.date ?? currentDay?.date ?? data?.firstBookableDay?.date;
    final pickedSlot =
        selection.slot == null || data == null || dayDate == null
            ? null
            : data.dayOf(dayDate)?.slots.where((s) => s.startsAt == selection.slot).firstOrNull;

    return Scaffold(
      appBar: AppBar(
        leading: const BackButton(),
        title: Text(rescheduleBookingId == null ? l10n.doctorScreenTitle : l10n.rescheduleTitle),
      ),
      body: doctor.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error:
            (error, _) => FailureView(
              error: error,
              onRetry:
                  () =>
                      ref
                        ..invalidate(doctorProvider(doctorId))
                        ..invalidate(availabilityProvider(doctorId)),
            ),
        data:
            (d) => ListView(
              padding: const EdgeInsetsDirectional.fromSTEB(20, 4, 20, 20),
              children: [
                _Header(doctor: d),
                const SizedBox(height: 14),
                _Stats(doctor: d),
                const SizedBox(height: 20),
                _SectionTitle(l10n.chooseDay),
                const SizedBox(height: 10),
                availability.when(
                  loading: () => const _PickerLoading(),
                  error:
                      (error, _) => FailureView(
                        error: error,
                        onRetry: () => ref.invalidate(availabilityProvider(doctorId)),
                      ),
                  data:
                      (all) => Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          _DayChips(
                            days: all.days,
                            selectedDate: dayDate,
                            onPick:
                                (date) => ref
                                    .read(slotSelectionProvider(doctorId).notifier)
                                    .pickDay(date),
                          ),
                          const SizedBox(height: 20),
                          _SectionTitle(l10n.chooseTime),
                          const SizedBox(height: 10),
                          _TimeGrid(
                            day: dayDate == null ? null : all.dayOf(dayDate),
                            selectedSlot: selection.slot,
                            currentSlot: rescheduleBookingId == null ? null : currentStartsAt,
                            onPick:
                                (slot) => ref
                                    .read(slotSelectionProvider(doctorId).notifier)
                                    .pickSlot(dayDate!, slot.startsAt),
                          ),
                        ],
                      ),
                ),
              ],
            ),
      ),
      bottomNavigationBar: Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(20, 8, 20, 12),
        child: _BookButton(
          doctorId: doctorId,
          rescheduleBookingId: rescheduleBookingId,
          slot: pickedSlot,
        ),
      ),
    );
  }
}

/// The reschedule's own day when it is still open for booking; `null` otherwise.
extension on DoctorProfileScreen {
  AvailabilityDay? _currentDay(DoctorAvailability? data) {
    final startsAt = currentStartsAt;
    if (rescheduleBookingId == null || startsAt == null || startsAt.length < 10 || data == null) {
      return null;
    }
    final day = data.dayOf(startsAt.substring(0, 10));
    return day == null || day.closed ? null : day;
  }
}

/// The sticky action: continue to the confirm screen, or in reschedule mode move the booking.
class _BookButton extends ConsumerStatefulWidget {
  const _BookButton({
    required this.doctorId,
    required this.rescheduleBookingId,
    required this.slot,
  });

  final String doctorId;
  final String? rescheduleBookingId;
  final Slot? slot;

  @override
  ConsumerState<_BookButton> createState() => _BookButtonState();
}

class _BookButtonState extends ConsumerState<_BookButton> {
  bool _busy = false;

  Future<void> _reschedule(String bookingId, Slot slot) async {
    final l10n = context.l10n;
    final router = GoRouter.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await ref.read(bookingActionsProvider).reschedule(bookingId, startsAt: slot.startsAt);
      router.go(AppRoutes.patientBookings);
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l10n.snackMoved(l10n.whenLabel(slot.time)))));
    } on Object catch (error) {
      if (mounted) setState(() => _busy = false);
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(bookingFailureMessage(l10n, error))));
      // Someone took the time (or it closed): show the fresh slots and drop the pick.
      ref
        ..invalidate(availabilityProvider(widget.doctorId))
        ..invalidate(slotSelectionProvider(widget.doctorId));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final slot = widget.slot;
    final bookingId = widget.rescheduleBookingId;
    final label =
        slot == null
            ? l10n.bookPickTime
            : (bookingId == null
                ? l10n.bookFor(l10n.whenLabel(slot.time))
                : l10n.rescheduleTo(l10n.whenLabel(slot.time)));
    return FilledButton(
      key: const Key('book-button'),
      onPressed:
          slot == null || _busy
              ? null
              : () =>
                  bookingId == null
                      ? context.push(AppRoutes.patientConfirm(widget.doctorId, slot.startsAt))
                      : _reschedule(bookingId, slot),
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(52),
        backgroundColor: brandTeal,
      ),
      child:
          _busy
              ? const SizedBox.square(
                dimension: 22,
                child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
              )
              : Text(label),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
  );
}

class _Header extends StatelessWidget {
  const _Header({required this.doctor});

  final Doctor doctor;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final languageCode = Localizations.localeOf(context).languageCode;
    final textTheme = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsetsDirectional.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Row(
        children: [
          DoctorAvatar(id: doctor.id, initials: doctor.initials(languageCode), size: 72),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  doctor.name(languageCode),
                  key: const Key('doctor-name'),
                  style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
                ),
                Text(
                  doctor.specialty.name(languageCode),
                  style: textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                ),
                const SizedBox(height: 4),
                Text(
                  l10n.doctorRatingLine(doctor.ratingAvg.toStringAsFixed(1), doctor.ratingCount),
                  style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Stats extends StatelessWidget {
  const _Stats({required this.doctor});

  final Doctor doctor;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Row(
      children: [
        Expanded(child: _Tile(label: l10n.statFee, value: l10n.feeEgp(doctor.feeEgp))),
        const SizedBox(width: 10),
        Expanded(
          child: _Tile(label: l10n.statVisit, value: l10n.visitMinutes(doctor.visitMinutes)),
        ),
        const SizedBox(width: 10),
        Expanded(child: _Tile(label: l10n.statReviews, value: '${doctor.ratingCount}')),
      ],
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsetsDirectional.symmetric(vertical: 12, horizontal: 8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        children: [
          Text(label, style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
          const SizedBox(height: 2),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
          ),
        ],
      ),
    );
  }
}

class _PickerLoading extends StatelessWidget {
  const _PickerLoading();

  @override
  Widget build(BuildContext context) => Semantics(
    label: context.l10n.skeletonLabel,
    child: Container(
      key: const Key('picker-loading'),
      height: 160,
      decoration: BoxDecoration(
        color: const Color(0xFFE8EEF0),
        borderRadius: BorderRadius.circular(16),
      ),
    ),
  );
}

class _DayChips extends StatelessWidget {
  const _DayChips({required this.days, required this.selectedDate, required this.onPick});

  final List<AvailabilityDay> days;
  final String? selectedDate;
  final ValueChanged<String> onPick;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    return SizedBox(
      height: 84,
      // A horizontal list starts at the reading start, so in Arabic the first day is on the right.
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: days.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, i) {
          final day = days[i];
          final date = DateTime.parse(day.date);
          final selected = day.date == selectedDate;
          final textColor = selected ? Colors.white : scheme.onSurface;
          final muted = selected ? Colors.white70 : scheme.onSurfaceVariant;
          return Semantics(
            button: true,
            selected: selected,
            enabled: !day.closed,
            label: '${l10n.shortDay(date)}${day.closed ? ', ${l10n.dayClosed}' : ''}',
            excludeSemantics: true,
            child: Material(
              color:
                  day.closed
                      ? const Color(0xFFEEF2F7)
                      : selected
                      ? brandTeal
                      : Colors.white,
              borderRadius: BorderRadius.circular(16),
              child: InkWell(
                key: Key('day-${day.date}'),
                borderRadius: BorderRadius.circular(16),
                onTap: day.closed ? null : () => onPick(day.date),
                child: Container(
                  width: 64,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: selected ? brandTeal : scheme.outlineVariant),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        l10n.weekdayShort(date),
                        style: TextStyle(fontSize: 12, color: day.closed ? scheme.outline : muted),
                      ),
                      Text(
                        '${date.day}',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                          color: day.closed ? scheme.outline : textColor,
                        ),
                      ),
                      if (day.closed)
                        Text(l10n.dayClosed, style: TextStyle(fontSize: 10, color: scheme.outline)),
                    ],
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _TimeGrid extends StatelessWidget {
  const _TimeGrid({
    required this.day,
    required this.selectedSlot,
    required this.currentSlot,
    required this.onPick,
  });

  final AvailabilityDay? day;
  final String? selectedSlot;

  /// `startsAt` of the booking being moved, shown outlined and not pickable.
  final String? currentSlot;
  final ValueChanged<Slot> onPick;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final slots = day?.slots ?? const <Slot>[];
    if (slots.isEmpty) {
      return Padding(
        padding: const EdgeInsetsDirectional.symmetric(vertical: 16),
        child: Text(
          l10n.timesEmptyDay,
          key: const Key('times-empty'),
          style: Theme.of(context).textTheme.bodyMedium,
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: slots.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 4,
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            mainAxisExtent: 48,
          ),
          itemBuilder:
              (context, i) => _SlotCell(
                slot: slots[i],
                selected: slots[i].startsAt == selectedSlot,
                current: slots[i].startsAt == currentSlot,
                onTap: () => onPick(slots[i]),
              ),
        ),
        const SizedBox(height: 10),
        Text(
          l10n.timesHelper,
          style: Theme.of(
            context,
          ).textTheme.bodySmall?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
        ),
      ],
    );
  }
}

class _SlotCell extends StatelessWidget {
  const _SlotCell({
    required this.slot,
    required this.selected,
    required this.current,
    required this.onTap,
  });

  final Slot slot;
  final bool selected;

  /// The time the booking being moved holds now.
  final bool current;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final label = l10n.clock(slot.time.minutes);
    final taken = !slot.available && !current;
    return Semantics(
      button: true,
      selected: selected,
      enabled: !taken && !current,
      label:
          current
              ? l10n.slotCurrent(label)
              : taken
              ? l10n.slotTaken(label)
              : label,
      excludeSemantics: true,
      child: Material(
        color:
            current
                ? _currentFill
                : taken
                ? _takenFill
                : selected
                ? brandTeal
                : Colors.white,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          key: Key('slot-${slot.startsAt}'),
          borderRadius: BorderRadius.circular(12),
          onTap: taken || current ? null : onTap,
          child: Container(
            alignment: Alignment.center,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color:
                    current
                        ? brandTeal
                        : taken
                        ? _takenFill
                        : (selected ? brandTeal : _slotBorder),
                width: current ? 2 : 1,
              ),
            ),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                label,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                  color:
                      current
                          ? brandTeal
                          : taken
                          ? scheme.onSurfaceVariant.withValues(alpha: 0.7)
                          : selected
                          ? Colors.white
                          : scheme.onSurface,
                  decoration: taken ? TextDecoration.lineThrough : null,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

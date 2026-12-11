import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';
import 'package:mawid/features/patient/presentation/doctor_avatar.dart';

/// One doctor on Home: avatar, name, "specialty · fee", the earliest free time and the rating.
class DoctorCard extends ConsumerWidget {
  const DoctorCard({required this.doctor, required this.languageCode, super.key});

  final Doctor doctor;
  final String languageCode;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final availability = ref.watch(availabilityProvider(doctor.id));

    final nextFree = availability.when(
      loading: () => const _NextFreeSkeleton(),
      // A failed availability call only hides this one line; the card stays usable.
      error: (_, _) => const SizedBox.shrink(),
      data: (data) {
        final next = data.nextFree;
        return Text(
          next == null ? l10n.nextFreeNone : l10n.nextFree(l10n.whenLabel(next.slot.time)),
          key: Key('next-free-${doctor.id}'),
          style: textTheme.bodySmall?.copyWith(color: brandTeal, fontWeight: FontWeight.w700),
        );
      },
    );

    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: scheme.outlineVariant),
      ),
      child: InkWell(
        key: Key('doctor-${doctor.id}'),
        borderRadius: BorderRadius.circular(16),
        onTap: () => context.push(AppRoutes.patientDoctor(doctor.id)),
        child: Padding(
          padding: const EdgeInsetsDirectional.all(14),
          child: Row(
            children: [
              DoctorAvatar(id: doctor.id, initials: doctor.initials(languageCode)),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      doctor.name(languageCode),
                      style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      l10n.doctorSubtitle(
                        doctor.specialty.name(languageCode),
                        l10n.feeEgp(doctor.feeEgp),
                      ),
                      style: textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                    ),
                    const SizedBox(height: 2),
                    nextFree,
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Semantics(
                label: l10n.ratingSemantics(doctor.ratingAvg.toStringAsFixed(1)),
                excludeSemantics: true,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.star_rounded, size: 16, color: Color(0xFFD97706)),
                    const SizedBox(width: 2),
                    Text(
                      doctor.ratingAvg.toStringAsFixed(1),
                      style: textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NextFreeSkeleton extends StatelessWidget {
  const _NextFreeSkeleton();

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.symmetric(vertical: 3),
    child: Container(
      key: const Key('next-free-loading'),
      width: 140,
      height: 10,
      decoration: BoxDecoration(
        color: const Color(0xFFE8EEF0),
        borderRadius: BorderRadius.circular(5),
      ),
    ),
  );
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';

/// Stand-in for the booking confirmation (MAW-16). It only proves the picked slot reached the
/// route; MAW-16 replaces the body with the real confirm-and-book flow.
class ConfirmPlaceholderScreen extends ConsumerWidget {
  const ConfirmPlaceholderScreen({required this.doctorId, required this.startsAt, super.key});

  final String doctorId;
  final String? startsAt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final languageCode = Localizations.localeOf(context).languageCode;
    final doctor = ref.watch(doctorProvider(doctorId)).valueOrNull;
    WallTime? time;
    try {
      time = startsAt == null ? null : WallTime.parse(startsAt!);
    } on FormatException {
      time = null;
    }
    return Scaffold(
      appBar: AppBar(leading: const BackButton(), title: Text(l10n.confirmTitle)),
      body: Center(
        child: Padding(
          padding: const EdgeInsetsDirectional.all(24),
          child: Text(
            key: const Key('confirm-placeholder'),
            time == null
                ? l10n.errorGeneric
                : l10n.confirmPlaceholder(l10n.whenLabel(time), doctor?.name(languageCode) ?? ''),
            textAlign: TextAlign.center,
          ),
        ),
      ),
    );
  }
}

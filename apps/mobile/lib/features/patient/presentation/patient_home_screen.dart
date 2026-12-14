import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/failure_view.dart';
import 'package:mawid/features/auth/presentation/account_menu.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';
import 'package:mawid/features/notifications/presentation/notification_bell.dart';
import 'package:mawid/features/patient/presentation/doctor_card.dart';

/// Patient "Home" tab (`m-home`): greeting, assistant banner, specialty chips and doctor cards.
class PatientHomeScreen extends ConsumerWidget {
  const PatientHomeScreen({this.showDebugTools = kDebugMode, super.key});

  /// Shows the link to the debug-only API status screen.
  final bool showDebugTools;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    final specialty = ref.watch(selectedSpecialtyProvider);
    final doctors = ref.watch(doctorsProvider(specialty));
    final languageCode = Localizations.localeOf(context).languageCode;

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            // Drop everything cached for the session, then wait for the visible list so the
            // spinner lasts until the new data is on screen.
            ref
              ..invalidate(specialtiesProvider)
              ..invalidate(doctorsProvider)
              ..invalidate(availabilityProvider);
            try {
              await ref.read(doctorsProvider(specialty).future);
            } on Object {
              // The error state below shows the failure; the spinner just ends.
            }
          },
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsetsDirectional.fromSTEB(20, 12, 20, 24),
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _greeting(context, ref),
                          style: textTheme.bodyMedium?.copyWith(
                            color: Theme.of(context).colorScheme.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          l10n.homeTitle,
                          style: textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
                        ),
                      ],
                    ),
                  ),
                  const NotificationBell(),
                  const AccountMenu(),
                ],
              ),
              const SizedBox(height: 16),
              const _ChatBanner(),
              const SizedBox(height: 20),
              Text(
                l10n.specialtiesTitle,
                style: textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              const _SpecialtyChips(),
              const SizedBox(height: 20),
              Text(
                l10n.doctorsTitle,
                style: textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              doctors.when(
                loading: () => const _DoctorSkeletons(),
                error:
                    (error, _) => FailureView(
                      error: error,
                      onRetry: () => ref.invalidate(doctorsProvider(specialty)),
                    ),
                data:
                    (list) =>
                        list.isEmpty
                            ? _EmptyDoctors(message: l10n.doctorsEmpty)
                            : Column(
                              children: [
                                for (final doctor in list)
                                  Padding(
                                    padding: const EdgeInsetsDirectional.only(bottom: 10),
                                    child: DoctorCard(doctor: doctor, languageCode: languageCode),
                                  ),
                              ],
                            ),
              ),
              if (showDebugTools) ...[
                const SizedBox(height: 8),
                OutlinedButton(
                  key: const Key('open-api-status'),
                  onPressed: () => context.push(AppRoutes.debugHealth),
                  child: Text(l10n.apiStatusOpen),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  String _greeting(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final fullName = ref.watch(authNotifierProvider).valueOrNull?.user.fullName ?? '';
    final parts = fullName.trim().split(RegExp(r'\s+'));
    final name = parts.first;
    final hour = ref.watch(nowProvider).hour;
    if (hour < 12) return l10n.homeGreetingMorning(name);
    if (hour < 18) return l10n.homeGreetingAfternoon(name);
    return l10n.homeGreetingEvening(name);
  }
}

class _ChatBanner extends StatelessWidget {
  const _ChatBanner();

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final textTheme = Theme.of(context).textTheme;
    return Material(
      color: brandTeal,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        key: const Key('chat-banner'),
        borderRadius: BorderRadius.circular(20),
        onTap: () => context.go(AppRoutes.patientAssistant),
        child: Padding(
          padding: const EdgeInsetsDirectional.all(16),
          child: Row(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(Icons.auto_awesome, color: Colors.white),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.chatBannerTitle,
                      style: textTheme.titleMedium?.copyWith(
                        color: Colors.white,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      l10n.chatBannerBody,
                      style: textTheme.bodySmall?.copyWith(color: const Color(0xFFCCFBF1)),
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

class _SpecialtyChips extends ConsumerWidget {
  const _SpecialtyChips();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final languageCode = Localizations.localeOf(context).languageCode;
    final selected = ref.watch(selectedSpecialtyProvider);
    // The catalogue failing must not hide the doctors: fall back to just "All".
    final specialties = ref.watch(specialtiesProvider).valueOrNull ?? const <Specialty>[];

    Widget chip({required String label, required String? key, required Key widgetKey}) {
      final isSelected = selected == key;
      return Padding(
        padding: const EdgeInsetsDirectional.only(end: 8),
        child: ChoiceChip(
          key: widgetKey,
          label: Text(label),
          selected: isSelected,
          showCheckmark: false,
          onSelected: (_) => ref.read(selectedSpecialtyProvider.notifier).state = key,
          selectedColor: brandTeal,
          backgroundColor: Colors.white,
          side: BorderSide(color: isSelected ? brandTeal : Theme.of(context).dividerColor),
          shape: const StadiumBorder(),
          labelStyle: TextStyle(
            color: isSelected ? Colors.white : Theme.of(context).colorScheme.onSurface,
            fontWeight: FontWeight.w600,
          ),
          padding: const EdgeInsetsDirectional.symmetric(horizontal: 8, vertical: 6),
        ),
      );
    }

    return SizedBox(
      height: 48,
      child: ListView(
        scrollDirection: Axis.horizontal,
        children: [
          chip(label: l10n.specialtyAll, key: null, widgetKey: const Key('specialty-all')),
          for (final s in specialties)
            chip(label: s.name(languageCode), key: s.key, widgetKey: Key('specialty-${s.key}')),
        ],
      ),
    );
  }
}

class _EmptyDoctors extends StatelessWidget {
  const _EmptyDoctors({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.symmetric(vertical: 32),
    child: Center(
      child: Text(
        message,
        key: const Key('doctors-empty'),
        textAlign: TextAlign.center,
        style: Theme.of(context).textTheme.bodyMedium,
      ),
    ),
  );
}

class _DoctorSkeletons extends StatelessWidget {
  const _DoctorSkeletons();

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: context.l10n.skeletonLabel,
      child: Column(
        key: const Key('doctors-loading'),
        children: [
          for (var i = 0; i < 3; i++)
            Container(
              height: 92,
              margin: const EdgeInsetsDirectional.only(bottom: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFE8EEF0),
                borderRadius: BorderRadius.circular(16),
              ),
            ),
        ],
      ),
    );
  }
}

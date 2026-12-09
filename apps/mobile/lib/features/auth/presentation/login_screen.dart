import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/language_switch.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/session_controller.dart';

/// Placeholder login: lets reviewers enter either shell until MAW-8 builds the real screen.
class LoginScreen extends ConsumerWidget {
  const LoginScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final session = ref.read(sessionControllerProvider.notifier);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(actions: const [LanguageSwitch()]),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Padding(
              padding: const EdgeInsetsDirectional.symmetric(horizontal: 24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.loginTitle,
                    style: theme.textTheme.headlineSmall,
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    l10n.loginPreviewSubtitle,
                    style: theme.textTheme.bodyMedium,
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 24),
                  FilledButton(
                    key: const Key('preview-patient'),
                    onPressed: () => session.startPreview(UserRole.patient),
                    child: Text(l10n.loginAsPatient),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton(
                    key: const Key('preview-doctor'),
                    onPressed: () => session.startPreview(UserRole.doctor),
                    child: Text(l10n.loginAsDoctor),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

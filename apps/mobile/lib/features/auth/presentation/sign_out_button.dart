import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/auth/presentation/session_controller.dart';

/// Icon-only sign-out action for app bars (labelled for screen readers).
class SignOutButton extends ConsumerWidget {
  const SignOutButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return IconButton(
      key: const Key('sign-out'),
      tooltip: context.l10n.signOut,
      // Icons.logout is not auto-mirrored; the arrow must point toward the reading end in RTL.
      icon: Transform.flip(
        flipX: Directionality.of(context) == TextDirection.rtl,
        child: const Icon(Icons.logout),
      ),
      onPressed: () => ref.read(sessionControllerProvider.notifier).signOut(),
    );
  }
}

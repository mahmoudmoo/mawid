import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/l10n/locale_controller.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';

/// Avatar button for app bars: shows the user's initials and opens a menu with name, email and
/// "Sign out". Renders nothing when signed out.
///
/// Built on [MenuAnchor] (an overlay owned by this widget) rather than a popup route: signing
/// out swaps the whole page tree, and a popup route that is still animating away would then
/// look up a widget that no longer exists.
class AccountMenu extends ConsumerWidget {
  const AccountMenu({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authNotifierProvider).valueOrNull?.user;
    if (user == null) return const SizedBox.shrink();
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return MenuAnchor(
      alignmentOffset: const Offset(0, 4),
      menuChildren: [
        Padding(
          padding: const EdgeInsetsDirectional.symmetric(horizontal: 16, vertical: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(user.fullName, style: theme.textTheme.titleSmall),
              Text(
                user.email,
                textDirection: TextDirection.ltr,
                style: theme.textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        MenuItemButton(
          key: const Key('menu-language'),
          onPressed: () => ref.read(localeControllerProvider.notifier).toggle(),
          leadingIcon: const Icon(Icons.translate, size: 20),
          child: Text(l10n.switchLanguage),
        ),
        MenuItemButton(
          key: const Key('sign-out'),
          onPressed: () => ref.read(authNotifierProvider.notifier).signOut(),
          // Icons.logout is not auto-mirrored; the arrow must point toward the reading end in
          // RTL.
          leadingIcon: Transform.flip(
            flipX: Directionality.of(context) == TextDirection.rtl,
            child: const Icon(Icons.logout, size: 20),
          ),
          child: Text(l10n.signOut),
        ),
      ],
      builder:
          (context, controller, child) => IconButton(
            key: const Key('avatar-menu'),
            tooltip: l10n.accountMenuLabel,
            onPressed: () => controller.isOpen ? controller.close() : controller.open(),
            icon: CircleAvatar(
              radius: 16,
              backgroundColor: scheme.primary,
              child: Text(
                user.initials,
                style: TextStyle(
                  color: scheme.onPrimary,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),
    );
  }
}

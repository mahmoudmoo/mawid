import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/l10n/locale_controller.dart';

/// App-bar button that flips the app between Arabic and English. Its label is the other
/// language's own name ("العربية" / "English"), the convention users recognise.
class LanguageSwitch extends ConsumerWidget {
  const LanguageSwitch({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return Semantics(
      hint: l10n.switchLanguageHint,
      child: TextButton.icon(
        key: const Key('language-switch'),
        onPressed: () => ref.read(localeControllerProvider.notifier).toggle(),
        icon: const Icon(Icons.translate, size: 20),
        label: Text(l10n.switchLanguage),
      ),
    );
  }
}

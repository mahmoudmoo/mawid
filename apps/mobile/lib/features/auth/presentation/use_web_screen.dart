import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/env.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/brand_logo.dart';
import 'package:mawid/core/widgets/language_switch.dart';
import 'package:mawid/features/auth/presentation/account_menu.dart';
import 'package:url_launcher/url_launcher.dart';

/// Opens [url] in the browser; returns whether it worked. A provider so tests can fake it.
typedef UrlOpener = Future<bool> Function(Uri url);

final urlOpenerProvider = Provider<UrlOpener>(
  (ref) => (url) => launchUrl(url, mode: LaunchMode.externalApplication),
);

/// Clinic admins manage the clinic from the web dashboard; the app has nothing for them.
class UseWebScreen extends ConsumerStatefulWidget {
  const UseWebScreen({super.key});

  @override
  ConsumerState<UseWebScreen> createState() => _UseWebScreenState();
}

class _UseWebScreenState extends ConsumerState<UseWebScreen> {
  var _failed = false;

  Future<void> _open() async {
    final opened = await ref.read(urlOpenerProvider)(Uri.parse(Env.dashboardUrl));
    if (mounted) setState(() => _failed = !opened);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(actions: const [LanguageSwitch(), AccountMenu()]),
      body: Center(
        child: Padding(
          padding: const EdgeInsetsDirectional.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const BrandLogo(size: 64),
                const SizedBox(height: 24),
                Text(
                  l10n.useWebTitle,
                  style: theme.textTheme.headlineSmall,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                Text(l10n.useWebBody, textAlign: TextAlign.center),
                const SizedBox(height: 24),
                FilledButton.icon(
                  key: const Key('open-dashboard'),
                  onPressed: _open,
                  icon: const Icon(Icons.open_in_new, size: 20),
                  label: Text(l10n.useWebOpen),
                ),
                if (_failed) ...[
                  const SizedBox(height: 12),
                  Text(
                    l10n.useWebOpenFailed,
                    textAlign: TextAlign.center,
                    style: TextStyle(color: theme.colorScheme.error),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

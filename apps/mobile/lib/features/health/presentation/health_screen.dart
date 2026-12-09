import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/failure_view.dart';
import 'package:mawid/features/health/presentation/health_providers.dart';

/// Debug-only screen proving the whole stack (env → dio → repository → Riverpod → UI) against
/// the real API. Only routed in debug builds.
class HealthScreen extends ConsumerWidget {
  const HealthScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final health = ref.watch(healthProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.apiStatusTitle)),
      body: health.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error:
            (error, _) => FailureView(error: error, onRetry: () => ref.invalidate(healthProvider)),
        data:
            (value) => ListView(
              padding: const EdgeInsetsDirectional.all(16),
              children: [
                ListTile(
                  leading: Icon(Icons.check_circle, color: Theme.of(context).colorScheme.primary),
                  title: Text(l10n.apiStatusOk),
                ),
                ListTile(title: Text(l10n.apiStatusVersion(value.version))),
                ListTile(title: Text(l10n.apiStatusUptime(value.uptime.floor()))),
              ],
            ),
      ),
    );
  }
}

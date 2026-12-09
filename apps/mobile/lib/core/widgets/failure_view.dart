import 'package:flutter/material.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/network/app_failure.dart';

/// Standard error state: a localized message, the request id (for support) and a retry button.
class FailureView extends StatelessWidget {
  const FailureView({required this.error, required this.onRetry, super.key});

  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final failure = error is AppFailure ? error as AppFailure : null;
    final message = failure?.code == AppErrorCode.network ? l10n.errorNetwork : l10n.errorGeneric;
    final requestId = failure?.requestId;

    return Center(
      child: Padding(
        padding: const EdgeInsetsDirectional.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline, size: 40, color: Theme.of(context).colorScheme.error),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (requestId != null) ...[
              const SizedBox(height: 4),
              Text(l10n.errorReference(requestId), style: Theme.of(context).textTheme.bodySmall),
            ],
            const SizedBox(height: 16),
            FilledButton(onPressed: onRetry, child: Text(l10n.retry)),
          ],
        ),
      ),
    );
  }
}

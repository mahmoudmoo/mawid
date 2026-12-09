import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/placeholder_screen.dart';
import 'package:mawid/features/auth/presentation/sign_out_button.dart';

/// Patient "Home" tab. Doctors and specialties arrive in a later issue.
class PatientHomeScreen extends StatelessWidget {
  const PatientHomeScreen({this.showDebugTools = kDebugMode, super.key});

  /// Shows the link to the debug-only API status screen.
  final bool showDebugTools;

  @override
  Widget build(BuildContext context) {
    return PlaceholderScreen(
      title: context.l10n.tabHome,
      actions: const [SignOutButton()],
      children: [
        if (showDebugTools) ...[
          const SizedBox(height: 16),
          OutlinedButton(
            key: const Key('open-api-status'),
            onPressed: () => context.push(AppRoutes.debugHealth),
            child: Text(context.l10n.apiStatusOpen),
          ),
        ],
      ],
    );
  }
}

/// Patient "Assistant" tab (AI chat lands in a later issue).
class PatientAssistantScreen extends StatelessWidget {
  const PatientAssistantScreen({super.key});

  @override
  Widget build(BuildContext context) => PlaceholderScreen(title: context.l10n.tabAssistant);
}

/// Patient "Bookings" tab.
class PatientBookingsScreen extends StatelessWidget {
  const PatientBookingsScreen({super.key});

  @override
  Widget build(BuildContext context) => PlaceholderScreen(title: context.l10n.tabBookings);
}

import 'package:flutter/material.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/placeholder_screen.dart';

export 'package:mawid/features/patient/presentation/patient_home_screen.dart';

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

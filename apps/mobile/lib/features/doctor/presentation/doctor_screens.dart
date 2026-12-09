import 'package:flutter/material.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/placeholder_screen.dart';
import 'package:mawid/features/auth/presentation/sign_out_button.dart';

/// Doctor "Today" tab: today's patients arrive in a later issue.
class DoctorTodayScreen extends StatelessWidget {
  const DoctorTodayScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      PlaceholderScreen(title: context.l10n.tabToday, actions: const [SignOutButton()]);
}

/// Doctor "Time off" tab.
class DoctorTimeOffScreen extends StatelessWidget {
  const DoctorTimeOffScreen({super.key});

  @override
  Widget build(BuildContext context) => PlaceholderScreen(title: context.l10n.tabTimeOff);
}

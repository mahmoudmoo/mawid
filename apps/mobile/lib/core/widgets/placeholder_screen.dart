import 'package:flutter/material.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/language_switch.dart';

/// Temporary body for tabs whose feature issue has not landed yet, so the shells, routing and
/// RTL can be exercised end to end from day one.
class PlaceholderScreen extends StatelessWidget {
  const PlaceholderScreen({
    required this.title,
    this.actions = const [],
    this.children = const [],
    super.key,
  });

  final String title;
  final List<Widget> actions;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(title), actions: [...actions, const LanguageSwitch()]),
      body: Center(
        child: Padding(
          padding: const EdgeInsetsDirectional.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                context.l10n.comingSoon,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodyLarge,
              ),
              ...children,
            ],
          ),
        ),
      ),
    );
  }
}

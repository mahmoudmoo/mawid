import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mawid/core/l10n/l10n.dart';

/// Bottom tab bar from the prototype: text tabs with a short indicator bar above the active one.
///
/// Tabs are laid out in a [Row], which follows the ambient [Directionality], so the first tab is
/// on the right in Arabic without any manual mirroring.
class TabShell extends StatelessWidget {
  const TabShell({required this.navigationShell, required this.labels, super.key});

  final StatefulNavigationShell navigationShell;
  final List<String> labels;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: _TabBar(
        labels: labels,
        currentIndex: navigationShell.currentIndex,
        onSelect:
            (index) => navigationShell.goBranch(
              index,
              // Re-tapping the active tab returns to its root, like native tab bars.
              initialLocation: index == navigationShell.currentIndex,
            ),
      ),
    );
  }
}

class _TabBar extends StatelessWidget {
  const _TabBar({required this.labels, required this.currentIndex, required this.onSelect});

  final List<String> labels;
  final int currentIndex;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      container: true,
      label: context.l10n.mainNavLabel,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: scheme.surface,
          border: Border(top: BorderSide(color: scheme.outlineVariant)),
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(8, 4, 8, 12),
            child: Row(
              children: [
                for (var i = 0; i < labels.length; i++)
                  Expanded(
                    child: _TabButton(
                      label: labels[i],
                      selected: i == currentIndex,
                      onTap: () => onSelect(i),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _TabButton extends StatelessWidget {
  const _TabButton({required this.label, required this.selected, required this.onTap});

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final color = selected ? scheme.primary : scheme.onSurfaceVariant;
    return Semantics(
      button: true,
      selected: selected,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 52),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 150),
                width: 24,
                height: 3,
                decoration: BoxDecoration(
                  color: selected ? scheme.primary : Colors.transparent,
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
              const SizedBox(height: 6),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12,
                  color: color,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

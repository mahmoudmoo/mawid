import 'package:flutter/material.dart';

/// The Mawid mark: a teal rounded square with a checked calendar, as in the prototype.
class BrandLogo extends StatelessWidget {
  const BrandLogo({this.size = 48, super.key});

  final double size;

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.primary,
          borderRadius: BorderRadius.circular(size / 3),
        ),
        child: Icon(Icons.event_available_outlined, color: Colors.white, size: size * 0.54),
      ),
    );
  }
}

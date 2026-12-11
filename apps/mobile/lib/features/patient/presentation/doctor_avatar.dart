import 'package:flutter/material.dart';

/// Pastel circle palette from the prototype (background, initials).
const List<(Color, Color)> _palette = [
  (Color(0xFFCCFBF1), Color(0xFF115E59)),
  (Color(0xFFE0E7FF), Color(0xFF3730A3)),
  (Color(0xFFFCE7F3), Color(0xFF9D174D)),
  (Color(0xFFFEF3C7), Color(0xFF92400E)),
  (Color(0xFFE0F2FE), Color(0xFF075985)),
];

/// Initials on a coloured circle. The colour is derived from the doctor's id, so a doctor keeps
/// the same colour on every screen and every launch.
class DoctorAvatar extends StatelessWidget {
  const DoctorAvatar({required this.id, required this.initials, this.size = 56, super.key});

  final String id;
  final String initials;
  final double size;

  @override
  Widget build(BuildContext context) {
    final (background, foreground) = _palette[id.codeUnits.fold<int>(0, (a, b) => a + b) % 5];
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: background, shape: BoxShape.circle),
        child: Text(
          initials,
          style: TextStyle(color: foreground, fontWeight: FontWeight.w700, fontSize: size * 0.32),
        ),
      ),
    );
  }
}

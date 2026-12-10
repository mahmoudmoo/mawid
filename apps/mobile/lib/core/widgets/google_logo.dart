import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Google's four-colour "G", drawn in code so the app bundles no third-party image file.
/// Decorative: the button's label carries the meaning, so it is excluded from semantics.
/// The logo is a brand mark and is never mirrored in RTL.
class GoogleLogo extends StatelessWidget {
  const GoogleLogo({super.key, this.size = 20});

  final double size;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: CustomPaint(size: Size.square(size), painter: const GoogleLogoPainter()),
  );
}

/// Paints the "G" as four arcs plus the blue crossbar, in Google's brand colours.
class GoogleLogoPainter extends CustomPainter {
  const GoogleLogoPainter();

  static const blue = Color(0xFF4285F4);
  static const green = Color(0xFF34A853);
  static const yellow = Color(0xFFFBBC05);
  static const red = Color(0xFFEA4335);

  static double _rad(double degrees) => degrees * math.pi / 180;

  @override
  void paint(Canvas canvas, Size size) {
    final stroke = size.width * 0.2;
    final rect = Rect.fromLTWH(stroke / 2, stroke / 2, size.width - stroke, size.height - stroke);
    Paint arc(Color color) =>
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = stroke;

    // Angles run clockwise from 3 o'clock.
    canvas
      ..drawArc(rect, _rad(-40), _rad(-100), false, arc(red))
      ..drawArc(rect, _rad(-140), _rad(-80), false, arc(yellow))
      ..drawArc(rect, _rad(140), _rad(-95), false, arc(green))
      ..drawArc(rect, _rad(45), _rad(-45), false, arc(blue))
      ..drawRect(
        Rect.fromLTWH(
          size.width / 2,
          size.height / 2 - stroke / 2,
          size.width / 2 - stroke / 4,
          stroke,
        ),
        Paint()..color = blue,
      );
  }

  @override
  bool shouldRepaint(covariant GoogleLogoPainter oldDelegate) => false;
}

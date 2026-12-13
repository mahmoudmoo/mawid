import 'package:flutter/material.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';

const _traceText = Color(0xFF334155);
const _traceBackground = Color(0xFFEEF2F2);
const _traceBorder = Color(0xFF94A3B8);

/// The dashed box listing the tools the assistant called for one answer, one `tool → name(args)`
/// line each. Tool names and arguments are code, so the box is always left-to-right and
/// monospace, also inside the Arabic layout.
class ToolTrace extends StatelessWidget {
  const ToolTrace({required this.calls, super.key});

  final List<AgentToolCall> calls;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: context.l10n.assistantToolTrace,
      child: Directionality(
        textDirection: TextDirection.ltr,
        child: CustomPaint(
          foregroundPainter: const _DashedBorderPainter(),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsetsDirectional.symmetric(horizontal: 8, vertical: 6),
            decoration: BoxDecoration(
              color: _traceBackground,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              calls.map((c) => c.trace).join('\n'),
              textAlign: TextAlign.left,
              style: const TextStyle(
                fontFamily: 'RobotoMono',
                fontFamilyFallback: ['Inter'],
                fontSize: 11,
                height: 1.5,
                color: _traceText,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _DashedBorderPainter extends CustomPainter {
  const _DashedBorderPainter();

  static const _dash = 4.0;
  static const _gap = 3.0;

  @override
  void paint(Canvas canvas, Size size) {
    final paint =
        Paint()
          ..color = _traceBorder
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1;
    final outline =
        Path()..addRRect(
          RRect.fromRectAndRadius((Offset.zero & size).deflate(0.5), const Radius.circular(8)),
        );
    for (final metric in outline.computeMetrics()) {
      var distance = 0.0;
      while (distance < metric.length) {
        canvas.drawPath(metric.extractPath(distance, distance + _dash), paint);
        distance += _dash + _gap;
      }
    }
  }

  @override
  bool shouldRepaint(_DashedBorderPainter oldDelegate) => false;
}

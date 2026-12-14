import 'package:flutter/material.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';

const _traceText = Color(0xFF334155);
const _traceBackground = Color(0xFFEEF2F2);
const _traceBorder = Color(0xFF94A3B8);

/// What the patient sees of the assistant's tool calls for one answer: a single tappable line
/// ("Used 2 tools" / "Working…") that expands to the dashed technical trace. Collapsed by default
/// because raw tool names and ids mean nothing to a patient; the expanded state lives here, so it is
/// per message (the bubble list keys each trace by message id).
///
/// Tool names and arguments are code, so the expanded box is always left-to-right and monospace,
/// also inside the Arabic layout. The summary line and its chevron follow the app's direction.
class ToolTrace extends StatefulWidget {
  const ToolTrace({required this.calls, this.streaming = false, super.key});

  final List<AgentToolCall> calls;

  /// While the answer streams the line shows progress and the trace stays collapsed.
  final bool streaming;

  @override
  State<ToolTrace> createState() => _ToolTraceState();
}

class _ToolTraceState extends State<ToolTrace> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final open = _expanded && !widget.streaming;
    final summary =
        widget.streaming
            ? l10n.assistantToolsWorking
            : l10n.assistantToolsUsed(widget.calls.length);
    final rtl = Directionality.of(context) == TextDirection.rtl;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          container: true,
          button: !widget.streaming,
          expanded: widget.streaming ? null : open,
          label: summary,
          hint:
              widget.streaming
                  ? null
                  : (open ? l10n.assistantToolsCollapseHint : l10n.assistantToolsExpandHint),
          excludeSemantics: true,
          onTap: widget.streaming ? null : _toggle,
          child: InkWell(
            key: const Key('tool-trace-toggle'),
            borderRadius: BorderRadius.circular(8),
            onTap: widget.streaming ? null : _toggle,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Padding(
                padding: const EdgeInsetsDirectional.symmetric(horizontal: 4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      '\u{1F527} $summary',
                      style: const TextStyle(fontSize: 12, color: _traceText),
                    ),
                    if (!widget.streaming)
                      Icon(
                        open ? Icons.expand_less : (rtl ? Icons.chevron_left : Icons.chevron_right),
                        size: 18,
                        color: _traceText,
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
        if (open)
          Directionality(
            textDirection: TextDirection.ltr,
            child: CustomPaint(
              key: const Key('tool-trace-details'),
              foregroundPainter: const _DashedBorderPainter(),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsetsDirectional.symmetric(horizontal: 8, vertical: 6),
                decoration: BoxDecoration(
                  color: _traceBackground,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  widget.calls.map((c) => c.trace).join('\n'),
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
      ],
    );
  }

  void _toggle() => setState(() => _expanded = !_expanded);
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

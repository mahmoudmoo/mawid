import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show Bidi;
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';
import 'package:mawid/features/assistant/presentation/chat_notifier.dart';
import 'package:mawid/features/assistant/presentation/tool_trace.dart';
import 'package:mawid/features/booking/presentation/booking_messages.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';

const _bubbleBorder = Color(0xFFE2E8F0);
const _muted = Color(0xFF475569);
const _cardBorder = Color(0xFF5EEAD4);
const _optionBackground = Color(0xFFF0FDFA);
const _optionText = Color(0xFF115E59);

/// The text for an answer that failed. Branches on the code only (Standards §11).
String assistantFailureMessage(AppLocalizations l10n, AppFailure failure) => switch (failure.code) {
  AppErrorCode.aiUnavailable => l10n.assistantUnavailable,
  AppErrorCode.aiTimeout => l10n.assistantTimeout,
  AppErrorCode.rateLimited => l10n.errorRateLimited,
  AppErrorCode.demoQuotaExceeded => l10n.assistantDemoLimit,
  AppErrorCode.network => l10n.errorNetwork,
  _ => l10n.errorGeneric,
};

/// The direction a message reads in, from its own words rather than the app's language: an
/// English answer in the Arabic layout keeps its full stop on the right, and vice versa.
TextDirection messageDirection(String text) =>
    Bidi.detectRtlDirectionality(text) ? TextDirection.rtl : TextDirection.ltr;

/// A white assistant bubble (also the welcome message and the "Checking…" indicator).
class AssistantBubble extends StatelessWidget {
  const AssistantBubble({required this.text, this.muted = false, super.key});

  final String text;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsetsDirectional.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: _bubbleBorder),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Text(
        text,
        textDirection: messageDirection(text),
        style: TextStyle(fontSize: muted ? 13 : 14, height: 1.55, color: muted ? _muted : null),
      ),
    );
  }
}

/// Lets a bubble take at most [fraction] of the row, on the start or the end side.
class _Aligned extends StatelessWidget {
  const _Aligned({required this.end, required this.fraction, required this.child});

  final bool end;
  final double fraction;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder:
          (context, constraints) => Align(
            alignment: end ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: constraints.maxWidth * fraction),
              child: child,
            ),
          ),
    );
  }
}

/// The welcome bubble at the top of every chat.
class WelcomeBubble extends StatelessWidget {
  const WelcomeBubble({super.key});

  @override
  Widget build(BuildContext context) => _Aligned(
    end: false,
    fraction: 0.88,
    child: AssistantBubble(text: context.l10n.assistantHello),
  );
}

/// A teal bubble with the patient's message; a failed one offers Retry under it.
class UserBubble extends StatelessWidget {
  const UserBubble({required this.message, required this.onRetry, super.key});

  final ChatMessage message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final failure = message.failure;
    return _Aligned(
      end: true,
      fraction: 0.8,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Container(
            padding: const EdgeInsetsDirectional.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(color: brandTeal, borderRadius: BorderRadius.circular(16)),
            child: Text(
              message.text,
              textDirection: messageDirection(message.text),
              style: const TextStyle(color: Colors.white, fontSize: 14, height: 1.5),
            ),
          ),
          if (failure != null) ...[
            const SizedBox(height: 4),
            Text(
              assistantFailureMessage(context.l10n, failure),
              key: Key('failure-${message.id}'),
              textAlign: TextAlign.end,
              style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.error),
            ),
            TextButton.icon(
              key: Key('retry-${message.id}'),
              onPressed: onRetry,
              icon: const Icon(Icons.refresh, size: 18),
              label: Text(context.l10n.retry),
            ),
          ],
        ],
      ),
    );
  }
}

/// An assistant answer: tool trace, text (or "Checking…" while waiting), quick replies and the
/// confirm card, stacked like the prototype.
class AnswerGroup extends StatelessWidget {
  const AnswerGroup({
    required this.message,
    required this.now,
    required this.showOptions,
    required this.onOption,
    required this.onConfirm,
    required this.onDismiss,
    super.key,
  });

  final ChatMessage message;
  final DateTime now;

  /// Only the latest complete answer's options can be tapped.
  final bool showOptions;

  /// `null` while an answer is streaming (options are then disabled).
  final ValueChanged<AgentOption>? onOption;
  final VoidCallback onConfirm;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    final proposal = message.proposal;
    final waiting = message.streaming && message.text.isEmpty;
    return _Aligned(
      end: false,
      fraction: 0.9,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (message.tools.isNotEmpty) ...[
            ToolTrace(
              key: Key('tool-trace-${message.id}'),
              calls: message.tools,
              streaming: message.streaming,
            ),
            const SizedBox(height: 6),
          ],
          if (message.text.isNotEmpty)
            AssistantBubble(key: Key('answer-${message.id}'), text: message.text)
          else if (waiting)
            AssistantBubble(
              key: const Key('assistant-thinking'),
              text: context.l10n.assistantThinking,
              muted: true,
            ),
          if (showOptions && message.options.isNotEmpty) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final (i, option) in message.options.indexed)
                  ActionChip(
                    key: Key('option-$i'),
                    label: Text(option.label),
                    onPressed: onOption == null ? null : () => onOption!(option),
                    backgroundColor: _optionBackground,
                    side: const BorderSide(color: _cardBorder),
                    labelStyle: const TextStyle(color: _optionText, fontWeight: FontWeight.w600),
                    shape: const StadiumBorder(),
                  ),
              ],
            ),
          ],
          if (proposal != null) ...[
            const SizedBox(height: 6),
            ProposalCard(
              key: Key('card-${proposal.id}'),
              proposal: proposal,
              phase: message.cardPhase(now)!,
              failure: message.cardFailure,
              onConfirm: onConfirm,
              onDismiss: onDismiss,
            ),
          ],
        ],
      ),
    );
  }
}

/// The confirm card of a proposal: what would happen, and Confirm / Not now until the patient
/// decides. Nothing is booked or cancelled until Confirm is tapped.
class ProposalCard extends StatelessWidget {
  const ProposalCard({
    required this.proposal,
    required this.phase,
    required this.failure,
    required this.onConfirm,
    required this.onDismiss,
    super.key,
  });

  final AgentProposal proposal;
  final CardPhase phase;
  final AppFailure? failure;
  final VoidCallback onConfirm;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final language = l10n.localeName;
    final (title, yes, no, done, declined) = switch (proposal.kind) {
      ProposalKind.book => (
        l10n.assistantCardBook,
        l10n.assistantConfirm,
        l10n.assistantNotNow,
        l10n.assistantBooked,
        l10n.assistantNotBooked,
      ),
      ProposalKind.cancel => (
        l10n.assistantCardCancel,
        l10n.assistantYesCancel,
        l10n.assistantKeep,
        l10n.assistantCancelled,
        l10n.assistantKept,
      ),
      ProposalKind.reschedule => (
        l10n.assistantCardReschedule,
        l10n.assistantConfirm,
        l10n.assistantNotNow,
        l10n.assistantMoved,
        l10n.assistantNotMoved,
      ),
    };
    final open = phase == CardPhase.open || phase == CardPhase.busy;
    final notice = switch (phase) {
      CardPhase.expired => l10n.assistantExpired,
      CardPhase.closed => l10n.assistantClosed,
      CardPhase.failed =>
        failure == null ? l10n.assistantFailed : bookingFailureMessage(l10n, failure!),
      // A transient error (offline, server busy): the card stays open to try again.
      CardPhase.open when failure != null => bookingFailureMessage(l10n, failure!),
      _ => null,
    };
    const detail = TextStyle(fontSize: 13, color: _muted);

    return Container(
      width: double.infinity,
      padding: const EdgeInsetsDirectional.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: _cardBorder),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          Text(
            '${proposal.doctorName(language)} · ${proposal.specialty.name(language)}',
            style: const TextStyle(fontSize: 14),
          ),
          const SizedBox(height: 6),
          Text(l10n.whenLabel(proposal.time), style: detail),
          const SizedBox(height: 6),
          Text('${l10n.confirmRowFee}: ${l10n.feeEgp(proposal.feeEgp)}', style: detail),
          if (notice != null) ...[
            const SizedBox(height: 8),
            Text(
              notice,
              key: const Key('card-notice'),
              style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.error),
            ),
          ],
          if (open) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: FilledButton(
                    key: Key('card-confirm-${proposal.id}'),
                    onPressed: phase == CardPhase.open ? onConfirm : null,
                    child:
                        phase == CardPhase.busy
                            ? const SizedBox.square(
                              dimension: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                            : Text(yes),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton(
                    key: Key('card-dismiss-${proposal.id}'),
                    onPressed: phase == CardPhase.open ? onDismiss : null,
                    child: Text(no),
                  ),
                ),
              ],
            ),
          ] else if (phase == CardPhase.confirmed || phase == CardPhase.dismissed) ...[
            const SizedBox(height: 8),
            _Pill(
              key: Key('card-pill-${proposal.id}'),
              label: phase == CardPhase.confirmed ? done : declined,
              positive: phase == CardPhase.confirmed,
            ),
          ],
        ],
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.label, required this.positive, super.key});

  final String label;
  final bool positive;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsetsDirectional.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: positive ? const Color(0xFFDCFCE7) : const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: positive ? const Color(0xFF166534) : _muted,
        ),
      ),
    );
  }
}
